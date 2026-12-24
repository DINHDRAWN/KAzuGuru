import {
  checkName,
  examResult,
  gradeOnDevice,
  newId,
  normalizeName,
  ValidationError,
  type ExamResult,
  type Attempt,
  type AttemptAnswer,
  type Exam,
  type ExamDraft,
  type ExamRun,
  type Exercise,
} from '@kazuguru/shared';
import { change, changeTime, db, recordChange, stamps } from './db.ts';
import { hideExercises } from './exercises.ts';

/**
 * Mock exams (M1–M5). A sitting is written into the local database after every change, so
 * closing the app loses nothing; its answers become attempts when it is handed in.
 */

export async function listExams(courseId: string): Promise<Exam[]> {
  const exams = await db.exams.where('course_id').equals(courseId).filter((e) => e.deleted_at === null).toArray();
  return exams.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function getExam(id: string): Promise<Exam | undefined> {
  const exam = await db.exams.get(id);
  return exam && exam.deleted_at === null ? exam : undefined;
}

export async function getRun(id: string): Promise<ExamRun | undefined> {
  const run = await db.exam_runs.get(id);
  return run && run.deleted_at === null ? run : undefined;
}

/** The sittings of an exam, newest first. */
export async function listRuns(examId: string): Promise<ExamRun[]> {
  const runs = await db.exam_runs.where('exam_id').equals(examId).filter((r) => r.deleted_at === null).toArray();
  return runs.sort((a, b) => b.started_at.localeCompare(a.started_at));
}

/** The questions of an exam, in its order. */
export async function examExercises(exam: Exam): Promise<Exercise[]> {
  const exercises = await db.exercises.bulkGet(exam.exercise_ids);
  return exercises.filter((e): e is Exercise => Boolean(e));
}

export async function runAttempts(runId: string): Promise<Attempt[]> {
  return db.attempts.filter((a) => a.exam_run_id === runId).toArray();
}

/** M3: a new sitting; the time runs from now. */
export async function startRun(exam: Exam): Promise<string> {
  const id = newId();
  await db.transaction('rw', db.exam_runs, db.outbox, async () => {
    const { now, stamp } = changeTime();
    const fields = {
      created_at: now,
      exam_id: exam.id,
      course_id: exam.course_id,
      started_at: now,
      draft_answers: { answers: {}, marked: [] } satisfies ExamDraft,
    };
    await db.exam_runs.add({ id, user_id: null, ...fields, handed_in_at: null, updated_at: now, deleted_at: null, field_times: stamps(Object.keys(fields), stamp) });
    await recordChange('exam_runs', id, 'create', fields, now);
  });
  return id;
}

/** Drafts are sent to the server at most this often while answers are typed. */
const SEND_EVERY_MS = 3000;
const pending = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Saves the answers so far on this device at once (SPEC: answers are saved after every change),
 * and sends them shortly after, so typing does not fill the outbox.
 */
export async function saveDraft(runId: string, draft: ExamDraft): Promise<void> {
  const run = await db.exam_runs.get(runId);
  if (!run || run.handed_in_at) return;
  const { now } = changeTime();
  await db.exam_runs.update(runId, { draft_answers: draft, updated_at: now });
  clearTimeout(pending.get(runId));
  pending.set(
    runId,
    setTimeout(() => void sendDraft(runId), SEND_EVERY_MS),
  );
}

/** Sends the current draft now, for example when the exam screen is left or the exam reopened. */
export async function sendDraft(runId: string): Promise<void> {
  clearTimeout(pending.get(runId));
  pending.delete(runId);
  await db.transaction('rw', db.exam_runs, db.outbox, async () => {
    const run = await db.exam_runs.get(runId);
    if (!run || run.handed_in_at) return;
    const { now, stamp } = changeTime();
    await db.exam_runs.update(runId, { field_times: { ...run.field_times, draft_answers: stamp } });
    await recordChange('exam_runs', runId, 'update', { draft_answers: run.draft_answers }, now);
  });
}

/**
 * M4, M5: hands the exam in. Each answer becomes an attempt: multiple choice and numbers are
 * graded on the device at once, the others wait for the AI or for the user's own points.
 */
export async function handIn(runId: string): Promise<void> {
  clearTimeout(pending.get(runId));
  pending.delete(runId);
  await db.transaction('rw', [db.exam_runs, db.exams, db.exercises, db.attempts, db.outbox], async () => {
    const run = await db.exam_runs.get(runId);
    if (!run || run.handed_in_at) return;
    const exam = await db.exams.get(run.exam_id);
    if (!exam) return;
    const { now, stamp } = changeTime();
    await db.exam_runs.update(runId, {
      handed_in_at: now,
      updated_at: now,
      field_times: { ...run.field_times, draft_answers: stamp, handed_in_at: stamp },
    });
    await recordChange('exam_runs', runId, 'update', { draft_answers: run.draft_answers, handed_in_at: now }, now);
    for (const exerciseId of exam.exercise_ids) {
      const answer = run.draft_answers.answers[exerciseId];
      const exercise = await db.exercises.get(exerciseId);
      if (!answer || !exercise || !answered(answer)) continue;
      const onDevice = gradeOnDevice(exercise, answer);
      const id = newId();
      const fields = {
        created_at: now,
        exercise_id: exercise.id,
        course_id: exercise.course_id,
        exam_run_id: runId,
        answer,
        has_photo: false,
        grading_status: onDevice === null ? ('waiting_for_ai' as const) : ('graded_on_device' as const),
        max_points: exercise.points,
        ...(onDevice === null ? {} : { self_score: onDevice }),
      };
      await db.attempts.add({
        id,
        user_id: null,
        self_score: null,
        ai_score: null,
        override_score: null,
        feedback: null,
        ...fields,
        updated_at: now,
        deleted_at: null,
        field_times: stamps(Object.keys(fields), stamp),
      });
      await recordChange('attempts', id, 'create', fields, now);
    }
  });
}

/** Whether an answer says anything at all; an empty one counts as open. */
export function answered(answer: AttemptAnswer | undefined): boolean {
  if (!answer) return false;
  if ('choice' in answer) return true;
  if ('value' in answer) return answer.value !== null;
  if ('text' in answer) return answer.text.trim() !== '';
  if ('knew' in answer) return true;
  return answer.code.trim() !== '';
}

/** Exams handed in at least once; their questions can then be practised too. */
export async function takenExamIds(courseId: string): Promise<Set<string>> {
  const runs = await db.exam_runs.where('course_id').equals(courseId).filter((r) => r.handed_in_at !== null && r.deleted_at === null).toArray();
  return new Set(runs.map((r) => r.exam_id));
}

/** M6: a new title for a mock exam. */
export async function renameExam(id: string, raw: string): Promise<void> {
  const error = checkName(raw, 'mock exam');
  if (error) throw new ValidationError(error);
  await change<Exam>('exams', id, { title: normalizeName(raw) });
}

/**
 * M6: a mock exam is deleted with its questions and sittings, after the user has been asked. The
 * answers stay as attempts (rule 2), but nothing shows or counts them any more: not practice,
 * repetition, nor the topic scores. The server deletes the rest on every other device.
 */
export async function deleteExam(id: string): Promise<void> {
  await db.transaction('rw', [db.exams, db.exercise_sets, db.exercises, db.exam_runs, db.outbox], async () => {
    const { now, stamp } = changeTime();
    await change<Exam>('exams', id, { deleted_at: now });
    const gone = (r: { deleted_at: string | null; updated_at: string; field_times: Record<string, string> }) => {
      if (r.deleted_at !== null) return;
      r.deleted_at = now;
      r.updated_at = now;
      r.field_times = { ...r.field_times, deleted_at: stamp };
    };
    // A mock exam has the id of its set.
    await db.exercise_sets.where('id').equals(id).modify(gone);
    await db.exam_runs.where('exam_id').equals(id).modify(gone);
    await hideExercises(id, now, stamp);
  });
}

export interface RunResult {
  run: ExamRun;
  result: ExamResult;
}

/** M7: every sitting that was handed in, newest first, with its points. */
export async function runResults(exam: Exam): Promise<RunResult[]> {
  const exercises = await examExercises(exam);
  const runs = (await listRuns(exam.id)).filter((r) => r.handed_in_at !== null);
  const results: RunResult[] = [];
  for (const run of runs) results.push({ run, result: examResult(exercises, await runAttempts(run.id)) });
  return results;
}
