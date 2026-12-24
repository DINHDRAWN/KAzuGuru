import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Exam, ExamRun, Exercise, ExerciseSet } from '@kazuguru/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeProvider } from './ai/fake.ts';
import { copiesOldExam, validatePlan } from './exercises/validate.ts';
import { finishExam } from './exercises/create.ts';
import { changeOf, createAccount, loginDevice, pull, push, testServer, type Device, type TestServer } from '../test/helpers.ts';

let server: TestServer;
let fake: FakeProvider;
let files = '';
let device: Device;
let courseId: string;
let open: TestServer | null = null;

afterEach(async () => {
  if (open) await open.close();
  open = null;
  if (files) rmSync(files, { recursive: true, force: true });
  files = '';
});

async function setUp() {
  files = mkdtempSync(join(tmpdir(), 'kazuguru-exam-'));
  fake = new FakeProvider();
  server = await testServer({ filesDir: files, provider: fake });
  open = server;
  const account = await createAccount(server.db);
  device = await loginDevice(server, 'laptop', account);
  courseId = randomUUID();
  await push(server, device, [
    changeOf('courses', courseId, 'create', { created_at: new Date().toISOString(), name: 'Ethics', language: 'en', exam_date: null, archived: false }),
  ]);
}

const PAGES = [
  'Autonomy means that people decide for themselves about matters that concern them. Consent requires that people know what they agree to.',
  'Fairness in decisions means that similar people are treated in a similar way. Group fairness compares error rates across groups.',
  'Privacy protects information about a person from being used without their knowledge. Surveillance can change how people behave.',
];
const OLD_EXAM = ['Question 1 (6 points). Explain why informed consent matters when a hospital shares patient records with researchers abroad.'];

async function addFile(name: string, pageTexts: string[], kind = 'slides'): Promise<string> {
  const id = randomUUID();
  const content = Buffer.from(pageTexts.map((t) => t.padEnd(2_900, ' ')).join('\n\n'), 'utf8');
  await push(server, device, [
    changeOf('materials', id, 'create', {
      created_at: new Date().toISOString(),
      course_id: courseId,
      name,
      kind,
      topic_ids: [],
      size: content.length,
      mime: 'text/plain',
    }),
  ]);
  await server.app.inject({
    method: 'PUT',
    url: `/api/uploads/${id}`,
    headers: { cookie: device.cookie, 'content-type': 'application/octet-stream', 'upload-offset': '0' },
    payload: content,
  });
  await server.worker.drain();
  return id;
}

async function createExam(materialIds: string[], options: { minutes?: number; points?: number } = {}) {
  const id = randomUUID();
  const res = await push(server, device, [
    changeOf('exercise_sets', id, 'create', {
      created_at: new Date().toISOString(),
      course_id: courseId,
      kind: 'exam',
      duration_minutes: options.minutes ?? 60,
      total_points: options.points ?? 22,
      topic_ids: [],
      material_ids: materialIds,
      types: ['multiple_choice', 'open_text'],
      difficulty: 'exam',
      count: 1,
      from_message_id: null,
    }),
  ]);
  expect(res.body.rejected).toEqual([]);
  return id;
}

async function records<T>(table: string): Promise<T[]> {
  const all = (await pull(server, device)).body.records as { table: string; record: T & { id: string } }[];
  const byId = new Map<string, T>();
  for (const r of all) if (r.table === table) byId.set(r.record.id, r.record);
  return [...byId.values()];
}

describe('M1, M2: creating a mock exam', () => {
  it('plans the exam, writes its questions with the planned points, and makes the exam', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const setId = await createExam([slides], { minutes: 45, points: 22 });
    await server.worker.drain();

    const set = (await records<ExerciseSet>('exercise_sets')).find((s) => s.id === setId)!;
    expect(set).toMatchObject({ status: 'done', kind: 'exam', count: 4, ready: 4 });
    const [exam] = await records<Exam>('exams');
    expect(exam).toMatchObject({ id: setId, set_id: setId, title: 'Mock exam 1', duration_minutes: 45, total_points: 22 });
    expect(exam!.exercise_ids).toHaveLength(4);
    const exercises = (await records<Exercise>('exercises')).filter((e) => e.set_id === setId);
    // The plan: questions of 5 points, the last with the rest; types in turn.
    const inOrder = exam!.exercise_ids.map((id) => exercises.find((e) => e.id === id)!);
    expect(inOrder.map((e) => e.points)).toEqual([5, 5, 5, 7]);
    expect(inOrder.map((e) => e.type)).toEqual(['multiple_choice', 'open_text', 'multiple_choice', 'open_text']);
  });

  it('follows old exams for style, but never uses them as a source (M2)', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const oldExam = await addFile('Exam 2025.txt', OLD_EXAM, 'old_exam');
    await createExam([slides, oldExam]);
    await server.worker.drain();

    const sent = fake.requests.map((r) => r.content.map((c) => (c.type === 'text' ? c.text : '')).join(''));
    const writes = sent.filter((t) => t.includes('<write_exercises>'));
    expect(writes.length).toBeGreaterThan(0);
    for (const text of writes) {
      expect(text).toMatch(/<old_exams>[\s\S]*informed consent[\s\S]*<\/old_exams>/);
      // The material the questions come from has no old exam pages.
      expect(/<material>([\s\S]*?)<\/material>/.exec(text)![1]).not.toContain('informed consent');
    }
    const oldPages = (await server.db.query('select id from pages where material_id = $1', [oldExam])).rows.map((r) => r.id);
    for (const e of await records<Exercise>('exercises')) {
      for (const p of e.source_page_ids) expect(oldPages).not.toContain(p);
    }
  });

  it('tells to tick course material when only old exams are ticked', async () => {
    await setUp();
    const oldExam = await addFile('Exam 2025.txt', OLD_EXAM, 'old_exam');
    const setId = await createExam([oldExam]);
    await server.worker.drain();
    const set = (await records<ExerciseSet>('exercise_sets')).find((s) => s.id === setId)!;
    expect(set).toMatchObject({ status: 'failed', error: 'Tick the course material too: old exams show only the style.' });
  });

  it('keeps the finished questions as an exam when stopped', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const setId = await createExam([slides], { points: 60 });
    const structured = fake.generateStructured.bind(fake);
    let writes = 0;
    fake.generateStructured = async (request, schema) => {
      const text = request.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
      if (text.includes('<write_exercises>') && ++writes === 2) {
        await push(server, device, [changeOf('exercise_sets', setId, 'update', { stop_at: new Date().toISOString() })]);
      }
      return structured(request, schema);
    };
    await server.worker.drain();
    const [exam] = await records<Exam>('exams');
    expect(exam!.exercise_ids.length).toBeGreaterThan(0);
    expect(exam!.exercise_ids.length).toBeLessThan(11);
  });
});

describe('M3: a sitting is kept while it runs', () => {
  it('stores the answers so far, then the hand-in, and grades the answers of the exam', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const examId = await createExam([slides]);
    await server.worker.drain();
    const [exam] = await records<Exam>('exams');
    const exercises = await records<Exercise>('exercises');
    const open = exercises.find((e) => e.type === 'open_text' && exam!.exercise_ids.includes(e.id))!;

    const runId = randomUUID();
    const started = new Date().toISOString();
    const draft = { answers: { [open.id]: { text: 'A draft' } }, marked: [open.id] };
    await push(server, device, [
      changeOf('exam_runs', runId, 'create', { created_at: started, exam_id: examId, course_id: courseId, started_at: started, draft_answers: draft }),
    ]);
    const final = { answers: { [open.id]: { text: `In my words: ${(open.solution as { answer: string }).answer}` } }, marked: [] };
    await push(server, device, [changeOf('exam_runs', runId, 'update', { draft_answers: final })]);
    const handedIn = new Date().toISOString();
    const attemptId = randomUUID();
    await push(server, device, [
      changeOf('exam_runs', runId, 'update', { handed_in_at: handedIn }),
      changeOf('attempts', attemptId, 'create', {
        created_at: handedIn,
        exercise_id: open.id,
        course_id: courseId,
        exam_run_id: runId,
        answer: final.answers[open.id],
        has_photo: false,
        grading_status: 'waiting_for_ai',
        max_points: open.points,
      }),
    ]);
    await server.worker.drain();
    const run = (await records<ExamRun>('exam_runs')).find((r) => r.id === runId)!;
    expect(run).toMatchObject({ draft_answers: final, handed_in_at: handedIn });
    const attempt = (await records<{ id: string; ai_score: number; exam_run_id: string }>('attempts')).find((a) => a.id === attemptId)!;
    expect(attempt).toMatchObject({ exam_run_id: runId, ai_score: open.points });
  });
});

describe('plans and copies', () => {
  it('makes the points of a plan add up to the total', () => {
    const q = (points: number) => ({ type: 'open_text' as const, points, topic_id: null, focus: 'x' });
    expect(validatePlan([q(10), q(20), q(9)], 40, [])!.map((p) => p.points)).toEqual([10, 21, 9]);
    expect(validatePlan([q(0.4), q(3)], 5, [])!.map((p) => p.points)).toEqual([1, 4]);
    expect(validatePlan([], 40, [])).toBeNull();
    expect(validatePlan([q(1), q(1)], 1, [])).toBeNull();
  });

  it('finds questions copied from an old exam, eight words or more in a row', () => {
    const old = ['Explain why informed consent matters when a hospital shares patient records with researchers abroad.'];
    expect(copiesOldExam('Discuss: why informed consent matters when a hospital shares patient records abroad', old)).toBe(true);
    expect(copiesOldExam('Why does informed consent matter for sharing medical data with other countries?', old)).toBe(false);
  });
});

describe('E11, M6: renaming and deleting sets and mock exams', () => {
  it('renames a mock exam; making it again keeps the new title, and other fields stay as the server made them', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const examId = await createExam([slides]);
    await server.worker.drain();

    expect((await push(server, device, [changeOf('exams', examId, 'update', { title: 'Probeklausur' })])).body.rejected).toEqual([]);
    // Only the title and deleting are a device's to change.
    expect((await push(server, device, [changeOf('exams', examId, 'update', { duration_minutes: 10 })])).body.rejected).toHaveLength(1);
    // Questions added later (E10) make the exam again.
    await finishExam(server.db, examId);
    const [exam] = await records<Exam>('exams');
    expect(exam).toMatchObject({ title: 'Probeklausur', duration_minutes: 60 });
  });

  it('a deleted mock exam takes its set, questions and sittings with it; the attempts stay (rule 2)', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const examId = await createExam([slides]);
    await server.worker.drain();
    const runId = randomUUID();
    const started = new Date().toISOString();
    await push(server, device, [
      changeOf('exam_runs', runId, 'create', { created_at: started, exam_id: examId, course_id: courseId, started_at: started, draft_answers: { answers: {}, marked: [] } }),
    ]);

    await push(server, device, [changeOf('exams', examId, 'update', { deleted_at: new Date().toISOString() })]);
    expect((await records<Exam>('exams'))[0]!.deleted_at).not.toBeNull();
    expect((await records<ExerciseSet>('exercise_sets')).find((s) => s.id === examId)!.deleted_at).not.toBeNull();
    const questions = (await records<Exercise>('exercises')).filter((e) => e.set_id === examId);
    expect(questions.length).toBeGreaterThan(0);
    expect(questions.every((e) => e.deleted_at !== null)).toBe(true);
    expect((await records<ExamRun>('exam_runs')).find((r) => r.id === runId)!.deleted_at).not.toBeNull();
    // It is not made again.
    await finishExam(server.db, examId);
    expect((await records<Exam>('exams'))[0]!.deleted_at).not.toBeNull();
  });

  it('a mock exam deleted while it is being made gets no questions', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const examId = await createExam([slides]);
    await push(server, device, [changeOf('exercise_sets', examId, 'update', { deleted_at: new Date().toISOString() })]);
    await server.worker.drain();
    expect(await records<Exam>('exams')).toEqual([]);
    expect((await records<Exercise>('exercises')).filter((e) => e.set_id === examId && e.deleted_at === null)).toEqual([]);
  });

  it('names a practice set sent without a title, and keeps the title a device sends', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const set = (title?: string, made = Date.now()) => {
      const id = randomUUID();
      return {
        id,
        change: changeOf('exercise_sets', id, 'create', {
          created_at: new Date(made).toISOString(),
          course_id: courseId,
          kind: 'practice',
          topic_ids: [],
          material_ids: [slides],
          types: ['multiple_choice'],
          difficulty: 'exam',
          count: 1,
          from_message_id: null,
          ...(title ? { title } : {}),
        }),
      };
    };
    const old = set(undefined, Date.now() - 1_000);
    const named = set('Woche 1');
    expect((await push(server, device, [old.change, named.change])).body.rejected).toEqual([]);
    await push(server, device, [changeOf('exercise_sets', named.id, 'update', { title: 'Woche 2' })]);
    const sets = await records<ExerciseSet>('exercise_sets');
    expect(sets.find((s) => s.id === old.id)!.title).toBe('Exercises 1');
    expect(sets.find((s) => s.id === named.id)!.title).toBe('Woche 2');
    // An empty title is refused.
    expect((await push(server, device, [changeOf('exercise_sets', named.id, 'update', { title: '  ' })])).body.rejected).toHaveLength(1);
  });
});
