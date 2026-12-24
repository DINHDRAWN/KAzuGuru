import {
  checkName,
  countingScore,
  gradeOnDevice,
  newId,
  normalizeName,
  repetition,
  topicScore,
  ValidationError,
  type Attempt,
  type AttemptAnswer,
  type Difficulty,
  type Exercise,
  type ExerciseSet,
  type ExerciseType,
} from '@kazuguru/shared';
import { change, changeTime, db, recordChange, stamps } from './db.ts';
import { takenExamIds } from './exams.ts';

/**
 * Exercises (E1–E10). Like everything else, screens write requests and answers into the local
 * database; the server creates the exercises and grades open answers, and the results arrive
 * with the next sync (rule 1). Multiple choice and numbers are graded here, also offline (E4).
 */

export interface NewSet {
  courseId: string;
  topicIds: string[];
  materialIds: string[];
  types: ExerciseType[];
  difficulty: Difficulty;
  count: number;
  fromMessageId?: string | null;
  /** M1: a mock exam, with its minutes and total points. */
  exam?: { minutes: number; points: number } | null;
}

export async function createSet(input: NewSet): Promise<string> {
  if (input.materialIds.length === 0) throw new ValidationError('Tick at least one file. The AI reads only what you tick.');
  if (input.types.length === 0 && !input.fromMessageId) throw new ValidationError('Choose at least one question type.');
  const id = newId();
  await db.transaction('rw', db.exercise_sets, db.outbox, async () => {
    const { now, stamp } = changeTime();
    const fields = {
      created_at: now,
      course_id: input.courseId,
      kind: input.exam ? ('exam' as const) : ('practice' as const),
      // E11: a mock exam's set has no title; the exam has its own (M6).
      ...(input.exam ? {} : { title: await nextSetTitle(input.courseId) }),
      duration_minutes: input.exam?.minutes ?? null,
      total_points: input.exam?.points ?? null,
      topic_ids: input.topicIds,
      material_ids: input.materialIds,
      types: input.types,
      difficulty: input.difficulty,
      // A mock exam's number of questions is set by the server's plan.
      count: input.exam ? 1 : input.count,
      from_message_id: input.fromMessageId ?? null,
    };
    await db.exercise_sets.add({
      id,
      user_id: null,
      ...fields,
      stop_at: null,
      retry_at: null,
      status: 'queued',
      files_read: false,
      written: 0,
      checked: 0,
      ready: 0,
      error: null,
      updated_at: now,
      deleted_at: null,
      field_times: stamps(Object.keys(fields), stamp),
    });
    await recordChange('exercise_sets', id, 'create', fields, now);
  });
  return id;
}

/** E11: "Exercises N", numbered in the order the sets of a course were made; numbers are not reused. */
async function nextSetTitle(courseId: string): Promise<string> {
  const made = await db.exercise_sets
    .where('course_id')
    .equals(courseId)
    .filter((s) => s.kind === 'practice' && !s.from_summary_id)
    .count();
  return `Exercises ${made + 1}`;
}

/** E11: the name shown for a set; sets synced before titles existed get theirs from the server. */
export function setTitle(set: ExerciseSet): string {
  return set.title ?? (set.from_summary_id ? 'Flashcards' : 'Exercises');
}

export interface SetOverview {
  set: ExerciseSet;
  /** Exercises that can be practised. */
  exercises: number;
  /** When one of them was last answered, or null. */
  lastPractised: string | null;
  /** Out of 100, like a topic's score (R4); null before the first graded answer. */
  score: number | null;
}

/** E11: every practice set of a course that has exercises, newest first. */
export async function listSets(courseId: string): Promise<SetOverview[]> {
  const sets = await db.exercise_sets
    .where('course_id')
    .equals(courseId)
    .filter((s) => s.deleted_at === null && s.kind === 'practice')
    .toArray();
  const exercises = await practiceExercises(courseId);
  const attempts = (await db.attempts.where('course_id').equals(courseId).toArray()).filter((a) => a.deleted_at === null);
  const lastByExercise = new Map<string, string>();
  for (const a of attempts) if ((lastByExercise.get(a.exercise_id) ?? '') < a.created_at) lastByExercise.set(a.exercise_id, a.created_at);
  return sets
    .map((set) => {
      const own = new Set(exercises.filter((e) => e.set_id === set.id).map((e) => e.id));
      const times = [...own].flatMap((id) => lastByExercise.get(id) ?? []);
      return {
        set,
        exercises: own.size,
        lastPractised: times.length ? times.sort().at(-1)! : null,
        score: topicScore(attempts.filter((a) => own.has(a.exercise_id))),
      };
    })
    .filter((o) => o.exercises > 0)
    .sort((a, b) => b.set.created_at.localeCompare(a.set.created_at));
}

/** E11: a new name for a set. */
export async function renameSet(id: string, raw: string): Promise<void> {
  const error = checkName(raw, 'set');
  if (error) throw new ValidationError(error);
  await change<ExerciseSet>('exercise_sets', id, { title: normalizeName(raw) });
}

/**
 * E11: a set is deleted with its exercises. Their attempts stay (rule 2), but nothing shows or
 * counts them any more. The server deletes the exercises on every other device.
 */
export async function deleteSet(id: string): Promise<void> {
  await db.transaction('rw', [db.exercise_sets, db.exercises, db.outbox], async () => {
    const { now, stamp } = changeTime();
    await change<ExerciseSet>('exercise_sets', id, { deleted_at: now });
    await hideExercises(id, now, stamp);
  });
}

/** Marks a set's exercises deleted on this device, at once; the server does the same for all devices. */
export async function hideExercises(setId: string, now: string, stamp: string): Promise<void> {
  await db.exercises
    .where('set_id')
    .equals(setId)
    .modify((e) => {
      if (e.deleted_at !== null) return;
      e.deleted_at = now;
      e.updated_at = now;
      e.field_times = { ...e.field_times, deleted_at: stamp };
    });
}

/** E9: Stop keeps the exercises that are finished. */
export function stopSet(id: string): Promise<void> {
  return change<ExerciseSet>('exercise_sets', id, { stop_at: changeTime().now }, { status: 'stopped' });
}

/** E10: create only the missing exercises. */
export function retrySet(id: string): Promise<void> {
  return change<ExerciseSet>('exercise_sets', id, { retry_at: changeTime().now }, { status: 'queued', error: null });
}

export async function getSet(id: string): Promise<ExerciseSet | undefined> {
  const set = await db.exercise_sets.get(id);
  return set && set.deleted_at === null ? set : undefined;
}

/** Sets that are not finished, or failed or stopped with exercises missing; newest first. */
export async function openSets(courseId: string): Promise<ExerciseSet[]> {
  const sets = await db.exercise_sets
    .where('course_id')
    .equals(courseId)
    .filter(
      (s) =>
        s.deleted_at === null &&
        s.from_message_id === null &&
        // Flashcards are made here at once (S7).
        !s.from_summary_id &&
        (s.status !== 'done' || s.ready < s.count) &&
        !(s.kind === 'exam' && s.status === 'stopped'),
    )
    .toArray();
  return sets.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/**
 * Exercises that can be practised. The questions of a mock exam join them once that exam has been
 * handed in, so its solutions are not seen before (M4). `topicIds` limits them to topics ("none":
 * the exercises for the whole course).
 */
export async function practiceExercises(courseId: string, setId?: string | null, topicIds?: string[] | null): Promise<Exercise[]> {
  const exercises = setId
    ? await db.exercises.where('set_id').equals(setId).toArray()
    : await db.exercises.where('course_id').equals(courseId).toArray();
  const courseSets = await db.exercise_sets.where('course_id').equals(courseId).toArray();
  const examSets = new Set(courseSets.filter((s) => s.kind === 'exam').map((s) => s.id));
  // E11, M6: a deleted set's exercises are gone, also one the AI was still writing.
  const deletedSets = new Set(courseSets.filter((s) => s.deleted_at !== null).map((s) => s.id));
  const taken = await takenExamIds(courseId);
  return exercises.filter(
    (e) =>
      e.deleted_at === null &&
      !deletedSets.has(e.set_id) &&
      e.status === 'ready' &&
      (!examSets.has(e.set_id) || taken.has(e.set_id)) &&
      (!topicIds || topicIds.includes(e.topic_id ?? 'none')),
  );
}

/**
 * The order of a practice session: exercises never tried first, then those with the lowest last
 * score. (Due dates come with repetition, milestone 7.)
 */
export async function practiceOrder(courseId: string, setId?: string | null, topicIds?: string[] | null): Promise<string[]> {
  const exercises = await practiceExercises(courseId, setId, topicIds);
  const attempts = await db.attempts.where('course_id').equals(courseId).toArray();
  const last = new Map<string, Attempt>();
  for (const a of attempts.sort((x, y) => x.created_at.localeCompare(y.created_at))) last.set(a.exercise_id, a);
  const share = (e: Exercise) => {
    const a = last.get(e.id);
    if (!a) return -1;
    const score = countingScore(a);
    return score === null ? 0.5 : score / Math.max(1, a.max_points);
  };
  return exercises
    .sort((a, b) => share(a) - share(b) || a.created_at.localeCompare(b.created_at))
    .map((e) => e.id);
}

export interface RoundRow {
  exercise: Exercise;
  /** Its place in the round, from 1. */
  n: number;
  /** Its points; null while the answer waits for its grade. */
  points: number | null;
  max: number;
  /** R2: the day it is due again. */
  due: string | null;
}

/** The end of a practice round: the answered exercises in their order, their points and when they come back. */
export async function roundResults(order: string[], attemptIds: Record<string, string>): Promise<RoundRow[]> {
  const answered = order.flatMap((id, i) => (attemptIds[id] ? [{ id, n: i + 1 }] : []));
  const exercises = await db.exercises.bulkGet(answered.map((a) => a.id));
  const attempts = await db.attempts.bulkGet(answered.map((a) => attemptIds[a.id]!));
  const history = (
    await db.attempts
      .where('exercise_id')
      .anyOf(answered.map((a) => a.id))
      .toArray()
  ).filter((a) => a.deleted_at === null);
  const examDates = new Map((await db.courses.toArray()).map((c) => [c.id, c.exam_date]));
  return answered.flatMap(({ n }, i) => {
    const exercise = exercises[i];
    const attempt = attempts[i];
    if (!exercise || exercise.deleted_at !== null || !attempt) return [];
    const own = history.filter((a) => a.exercise_id === exercise.id);
    return [{ exercise, n, points: countingScore(attempt), max: attempt.max_points, due: repetition(own, examDates.get(exercise.course_id) ?? null).due }];
  });
}

/**
 * An answer to an exercise. Multiple choice and numbers are graded here at once (E4); open text,
 * code and photos wait for the AI (E5, E6), and can be graded by hand meanwhile.
 */
export async function answerExercise(exercise: Exercise, answer: AttemptAnswer, photo?: Blob | null): Promise<string> {
  const id = newId();
  const onDevice = gradeOnDevice(exercise, answer);
  await db.transaction('rw', db.attempts, db.photos, db.outbox, async () => {
    const { now, stamp } = changeTime();
    const fields = {
      created_at: now,
      exercise_id: exercise.id,
      course_id: exercise.course_id,
      exam_run_id: null,
      answer,
      has_photo: Boolean(photo),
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
    if (photo) await db.photos.add({ id, photo, sent: false });
    await recordChange('attempts', id, 'create', fields, now);
  });
  return id;
}

/** Points given by the user while the AI grade is not there (SPEC, Offline use). */
export async function selfGrade(attemptId: string, points: number): Promise<void> {
  const attempt = await db.attempts.get(attemptId);
  if (!attempt) return;
  const fields: Record<string, unknown> = { self_score: points };
  // A grade the AI has given stays the one that counts.
  if (attempt.grading_status === 'waiting_for_ai') fields.grading_status = 'self_graded';
  await change<Attempt>('attempts', attemptId, fields);
}

export async function getExercise(id: string): Promise<Exercise | undefined> {
  return db.exercises.get(id);
}

export async function getAttempt(id: string): Promise<Attempt | undefined> {
  return db.attempts.get(id);
}

export async function getPhoto(attemptId: string): Promise<Blob | undefined> {
  return (await db.photos.get(attemptId))?.photo;
}
