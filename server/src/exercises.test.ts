import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Attempt, Exercise, ExerciseSet, ExerciseType } from '@kazuguru/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeProvider } from './ai/fake.ts';
import { AiRefusedError } from './ai/provider.ts';
import type { WrittenExercise } from './exercises/prompts.ts';
import { gradeFeedback, passesCheck, validateWritten } from './exercises/validate.ts';
import { batchPages } from './exercises/create.ts';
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

async function setUp(options: { limitEur?: number } = {}) {
  files = mkdtempSync(join(tmpdir(), 'kazuguru-ex-'));
  fake = new FakeProvider();
  server = await testServer({ filesDir: files, limitEur: options.limitEur, provider: fake });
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

async function addFile(name: string, pageTexts: string[]): Promise<string> {
  const id = randomUUID();
  const content = Buffer.from(pageTexts.map((t) => t.padEnd(2_900, ' ')).join('\n\n'), 'utf8');
  await push(server, device, [
    changeOf('materials', id, 'create', {
      created_at: new Date().toISOString(),
      course_id: courseId,
      name,
      kind: 'slides',
      topic_ids: [],
      size: content.length,
      mime: 'text/plain',
    }),
  ]);
  const res = await server.app.inject({
    method: 'PUT',
    url: `/api/uploads/${id}`,
    headers: { cookie: device.cookie, 'content-type': 'application/octet-stream', 'upload-offset': '0' },
    payload: content,
  });
  expect(res.statusCode).toBe(200);
  await server.worker.drain();
  return id;
}

async function createSet(materialIds: string[], options: { count?: number; types?: ExerciseType[]; fromMessageId?: string } = {}) {
  const id = randomUUID();
  const res = await push(server, device, [
    changeOf('exercise_sets', id, 'create', {
      created_at: new Date().toISOString(),
      course_id: courseId,
      kind: 'practice',
      topic_ids: [],
      material_ids: materialIds,
      types: options.types ?? ['multiple_choice', 'numeric', 'open_text', 'code'],
      difficulty: 'exam',
      count: options.count ?? 6,
      from_message_id: options.fromMessageId ?? null,
    }),
  ]);
  expect(res.body.rejected).toEqual([]);
  return id;
}

async function records<T>(table: string): Promise<T[]> {
  const all = (await pull(server, device)).body.records as { table: string; record: T & { id: string } }[];
  // The newest version of each record.
  const byId = new Map<string, T>();
  for (const r of all) if (r.table === table) byId.set(r.record.id, r.record);
  return [...byId.values()];
}

const setOf = async (id: string) => (await records<ExerciseSet>('exercise_sets')).find((s) => s.id === id)!;
const exercisesOf = async (setId: string) => (await records<Exercise>('exercises')).filter((e) => e.set_id === setId);

describe('E1, E3: creating a set from the ticked files', () => {
  it('writes, checks and stores exercises of every type with solution, rubric and source pages', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const setId = await createSet([slides], { count: 8 });
    await server.worker.drain();

    const set = await setOf(setId);
    expect(set).toMatchObject({ status: 'done', ready: 8, files_read: true, error: null });
    const exercises = await exercisesOf(setId);
    expect(exercises).toHaveLength(8);
    expect(new Set(exercises.map((e) => e.type))).toEqual(new Set(['multiple_choice', 'numeric', 'open_text', 'code']));
    const pageIds = (await server.db.query('select id from pages where material_id = $1', [slides])).rows.map((r) => r.id);
    for (const e of exercises) {
      expect(e.status).toBe('ready');
      expect(e.rubric.length).toBeGreaterThan(0);
      expect(e.points).toBe(e.rubric.reduce((sum, r) => sum + r.points, 0));
      expect(e.source_page_ids.length).toBeGreaterThan(0);
      for (const p of e.source_page_ids) expect(pageIds).toContain(p);
    }
    // Step 6: multiple choice exercises with a wrong solution were caught and not stored.
    const choices = exercises.filter((e) => e.type === 'multiple_choice');
    for (const e of choices) expect((e.solution as { correct: number }).correct).toBe(0);
    expect(set.checked).toBe(8);
  });

  it('reads only the ticked files (rule 3)', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    await addFile('Other.txt', ['Thermodynamics describes heat and work in closed systems of particles.']);
    const setId = await createSet([slides], { count: 3, types: ['open_text'] });
    await server.worker.drain();
    const sent = fake.requests.map((r) => r.content.map((c) => (c.type === 'text' ? c.text : '')).join('')).join('\n');
    expect(sent).toContain('Autonomy');
    expect(sent).not.toContain('Thermodynamics');
    expect(await exercisesOf(setId)).toHaveLength(3);
  });

  it('makes an exercise from the sources of an answer (A8)', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const question = randomUUID();
    await push(server, device, [
      changeOf('messages', question, 'create', {
        created_at: new Date().toISOString(),
        course_id: courseId,
        conversation_id: randomUUID(),
        role: 'user',
        text: 'What does group fairness compare across groups?',
        material_ids: [slides],
        page_id: null,
      }),
    ]);
    await server.worker.drain();
    const answer = (await records<{ id: string; reply_to: string; sources: { page_id: string }[] }>('messages')).find((m) => m.reply_to === question)!;
    const setId = await createSet([slides], { count: 1, types: [], fromMessageId: answer.id });
    await server.worker.drain();
    const [exercise] = await exercisesOf(setId);
    expect(exercise!.source_page_ids).toEqual([answer.sources[0]!.page_id]);
  });
});

describe('E9, E10: Stop, failures and the missing exercises', () => {
  it('Stop keeps the exercises that are finished', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const setId = await createSet([slides], { count: 15, types: ['open_text'] });
    const structured = fake.generateStructured.bind(fake);
    let writes = 0;
    fake.generateStructured = async (request, schema) => {
      const text = request.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
      if (text.includes('<write_exercises>') && ++writes === 2) {
        // The user taps Stop while the second batch is being written.
        await push(server, device, [changeOf('exercise_sets', setId, 'update', { stop_at: new Date().toISOString() })]);
      }
      return structured(request, schema);
    };
    await server.worker.drain();
    const set = await setOf(setId);
    expect(set.status).toBe('stopped');
    expect(set.ready).toBe(10);
    expect(await exercisesOf(setId)).toHaveLength(10);
  });

  it('keeps finished exercises after a failure, says why, and creates only the missing ones', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    const setId = await createSet([slides], { count: 10, types: ['open_text'] });
    const structured = fake.generateStructured.bind(fake);
    let writes = 0;
    fake.generateStructured = async (request, schema) => {
      const text = request.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
      if (text.includes('<write_exercises>') && ++writes === 2) throw new AiRefusedError();
      return structured(request, schema);
    };
    await server.worker.drain();
    let set = await setOf(setId);
    expect(set).toMatchObject({ status: 'failed', ready: 5, error: 'The AI declined to write exercises from this material.' });

    // "Create the missing 5"
    await push(server, device, [changeOf('exercise_sets', setId, 'update', { retry_at: new Date().toISOString() })]);
    await server.worker.drain();
    set = await setOf(setId);
    expect(set).toMatchObject({ status: 'done', ready: 10, error: null });
    expect(await exercisesOf(setId)).toHaveLength(10);
  });

  it('lets answers to questions go first while a set is being created', async () => {
    await setUp();
    const slides = await addFile('Slides.txt', PAGES);
    await createSet([slides], { count: 15, types: ['open_text'] });
    await push(server, device, [
      changeOf('messages', randomUUID(), 'create', {
        created_at: new Date().toISOString(),
        course_id: courseId,
        conversation_id: randomUUID(),
        role: 'user',
        text: 'What does group fairness compare across groups?',
        material_ids: [slides],
        page_id: null,
      }),
    ]);
    await server.worker.drain();
    const kinds = fake.requests.map((r) => {
      const text = r.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
      return text.includes('<write_exercises>') ? 'write' : text.includes('<question>') ? 'answer' : 'other';
    });
    // The set was asked for first, but the question is answered before its first batch.
    expect(kinds.indexOf('answer')).toBeLessThan(kinds.indexOf('write'));
    expect(kinds.filter((k) => k === 'write')).toHaveLength(3);
  });

  it('waits at the monthly limit (rule 6)', async () => {
    await setUp({ limitEur: 0 });
    const slides = await addFile('Slides.txt', PAGES);
    const setId = await createSet([slides], { count: 3 });
    await server.worker.drain();
    expect((await setOf(setId)).status).toBe('waiting_for_budget');
  });
});

describe('E5, E6, E7, E8: attempts and grading', () => {
  async function openExercise() {
    const slides = await addFile('Slides.txt', PAGES);
    const setId = await createSet([slides], { count: 1, types: ['open_text'] });
    await server.worker.drain();
    return (await exercisesOf(setId))[0]!;
  }

  async function attempt(exercise: Exercise, answer: Record<string, unknown>, options: { photo?: boolean } = {}) {
    const id = randomUUID();
    const res = await push(server, device, [
      changeOf('attempts', id, 'create', {
        created_at: new Date().toISOString(),
        exercise_id: exercise.id,
        course_id: courseId,
        exam_run_id: null,
        answer,
        has_photo: options.photo ?? false,
        grading_status: 'waiting_for_ai',
        max_points: exercise.points,
      }),
    ]);
    expect(res.body.rejected).toEqual([]);
    await server.worker.drain();
    return id;
  }
  const attemptOf = async (id: string) => (await records<Attempt>('attempts')).find((a) => a.id === id)!;

  it('grades open text per criterion, with the quoted part of the answer', async () => {
    await setUp();
    const exercise = await openExercise();
    const model = (exercise.solution as { answer: string }).answer;
    const good = await attemptOf(await attempt(exercise, { text: `In my words: ${model}` }));
    expect(good).toMatchObject({ grading_status: 'graded_by_ai', ai_score: exercise.points });
    expect(good.feedback!.criteria).toHaveLength(exercise.rubric.length);
    expect(good.feedback!.criteria[0]!.quote).toContain('In my words');

    const poor = await attemptOf(await attempt(exercise, { text: 'I do not know.' }));
    expect(poor).toMatchObject({ grading_status: 'graded_by_ai', ai_score: 0 });
    expect(poor.feedback!.criteria[0]!.comment).toMatch(/Missing/);
  });

  it('grades a photo once it has arrived, and says when it cannot read one (E6)', async () => {
    await setUp();
    const exercise = await openExercise();
    const id = await attempt(exercise, { text: '' }, { photo: true });
    expect((await attemptOf(id)).grading_status).toBe('waiting_for_ai');
    const res = await server.app.inject({
      method: 'PUT',
      url: `/api/attempts/${id}/photo`,
      headers: { cookie: device.cookie, 'content-type': 'image/jpeg' },
      payload: Buffer.from('jpeg bytes'),
    });
    expect(res.statusCode).toBe(200);
    await server.worker.drain();
    const graded = await attemptOf(id);
    expect(graded.grading_status).toBe('graded_by_ai');
    expect(graded.feedback!.unreadable).toBe(false);

    const unreadable = await attemptOf(await attempt(exercise, { text: 'UNREADABLE scribbles' }));
    expect(unreadable).toMatchObject({ ai_score: null, grading_status: 'graded_by_ai' });
    expect(unreadable.feedback!.unreadable).toBe(true);
  });

  it('lets a device report an exercise and set points, but not change an answer or write exercises', async () => {
    await setUp();
    const exercise = await openExercise();
    const id = await attempt(exercise, { text: 'I do not know.' });
    const res = await push(server, device, [
      changeOf('attempts', id, 'update', { override_score: 1, answer: { text: 'A better answer' } }),
      changeOf('exercises', exercise.id, 'update', { status: 'reported' }),
      changeOf('exercises', exercise.id, 'update', { prompt: 'Changed' }),
    ]);
    // A device may not change the text of an exercise at all: after it was made, only its status
    // can change, so the new text is dropped (below).
    expect(res.body.rejected).toHaveLength(0);
    const changed = await attemptOf(id);
    expect(changed.override_score).toBe(1);
    expect(changed.answer).toEqual({ text: 'I do not know.' });
    const reported = (await records<Exercise>('exercises')).find((e) => e.id === exercise.id)!;
    expect(reported).toMatchObject({ status: 'reported', prompt: exercise.prompt });

    const forged = await push(server, device, [changeOf('exercises', randomUUID(), 'create', { status: 'reported' })]);
    expect(forged.body.rejected).toHaveLength(1);
  });

  it('never writes answers into the log (rule 5)', async () => {
    await setUp();
    const exercise = await openExercise();
    await attempt(exercise, { text: 'A very private answer about consent' });
    expect(server.logs()).not.toContain('private answer');
  });
});

describe('pages for each batch', () => {
  it('cover the whole material across the batches of a set, not only its first file', () => {
    const pages = Array.from({ length: 200 }, (_, i) => ({ text: `page ${i} `.padEnd(1_500, 'x') }));
    const seen = new Set<string>();
    for (let b = 0; b < 12; b++) for (const p of batchPages(pages, b, 'set-1')) seen.add(p.text.slice(0, 9));
    // 200 pages of 1,500 characters are 13 windows; 12 batches reach almost all of them.
    expect(seen.size).toBeGreaterThan(150);
    const first = batchPages(pages, 0, 'set-1');
    expect(first.reduce((sum, p) => sum + p.text.length, 0)).toBeLessThanOrEqual(24_000);
    expect(batchPages(pages, 0, 'set-1')).toEqual(first);
    expect(batchPages(pages.slice(0, 5), 3, 'set-1')).toHaveLength(5);
  });
});

describe('the checks of step 5 and the grade', () => {
  const written = (fields: Partial<WrittenExercise>): WrittenExercise => ({
    type: 'multiple_choice',
    topic_id: null,
    title: 'Fairness',
    task: 'Which statement describes individual fairness?',
    options: ['Similar people are treated alike.', 'Error rates match.', 'Same number of decisions.', 'Group unknown.'],
    correct_option: 0,
    value: null,
    tolerance: null,
    unit: null,
    model_answer: null,
    language: null,
    explanation: 'Page 17.',
    rubric: [{ points: 1, criterion: 'Correct answer' }],
    source_pages: ['P1'],
    ...fields,
  });
  const allowed = { refs: ['P1', 'P2'], topicIds: [], types: null };

  it('rejects missing fields and source pages that do not exist (step 5)', () => {
    expect(validateWritten(written({}), allowed)).toMatchObject({ prompt: 'Fairness\nWhich statement describes individual fairness?' });
    expect(validateWritten(written({ source_pages: ['P9' as 'P1'] }), allowed)).toEqual({ rejected: 'no source page' });
    expect(validateWritten(written({ correct_option: 7 }), allowed)).toEqual({ rejected: 'correct option' });
    expect(validateWritten(written({ options: ['A', 'A', 'B'] }), allowed)).toEqual({ rejected: 'options repeat' });
    expect(validateWritten(written({ type: 'numeric', value: null }), allowed)).toEqual({ rejected: 'value' });
    expect(validateWritten(written({ type: 'open_text', model_answer: ' ' }), allowed)).toEqual({ rejected: 'model answer' });
    expect(validateWritten(written({ rubric: [] }), allowed)).toEqual({ rejected: 'rubric' });
  });

  it('discards an exercise when the second call disagrees (step 6)', () => {
    const exercise = validateWritten(written({}), allowed) as Exclude<ReturnType<typeof validateWritten>, { rejected: string }>;
    const result = { id: 'E1', answerable_from_pages: true, chosen_option: 0, value: null, solution_correct: null, rubric_fits: null, problem: '' };
    expect(passesCheck(exercise, result)).toBe(true);
    expect(passesCheck(exercise, { ...result, chosen_option: 1 })).toBe(false);
    expect(passesCheck(exercise, { ...result, answerable_from_pages: false })).toBe(false);
  });

  it('keeps points within each criterion and only quotes that are in the answer', () => {
    const rubric = [
      { points: 2, criterion: 'Clear position' },
      { points: 2, criterion: 'Two concepts' },
    ];
    const { score, feedback } = gradeFeedback(
      {
        readable: true,
        unsure: false,
        transcript: '',
        summary: 'Good case, one gap',
        criteria: [
          { index: 0, points: 5, quote: 'No, not in this form', comment: 'Clear.' },
          { index: 1, points: 1, quote: 'words the student never wrote', comment: 'One concept.' },
        ],
      },
      rubric,
      'No, not in this form. Students cannot agree to a score they do not know about.',
    );
    expect(score).toBe(3);
    expect(feedback.criteria.map((c) => [c.points, c.quote])).toEqual([
      [2, 'No, not in this form'],
      [1, ''],
    ]);
  });
});
