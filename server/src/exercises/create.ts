import { randomUUID } from 'node:crypto';
import type { Difficulty, ExerciseSetStatus, ExerciseType } from '@kazuguru/shared';
import { lockChanges, transaction } from '../db/db.ts';
import type { JobOutcome, JobRow, WorkContext } from '../materials/process.ts';
import { serverStamps, serverUpdate } from '../sync/server-write.ts';
import { checkRequest, checkSchema, writeRequest, writeSchema, type ExerciseToCheck, type PageForExercise } from './prompts.ts';
import { passesCheck, validateWritten, type CheckedFields } from './validate.ts';

/**
 * Creating a set of exercises (E1, E9, E10; SPEC, AI design steps 3 to 7), as a server job that
 * keeps working when the app is closed. Finished exercises are saved one batch at a time, so Stop
 * or a failure keeps them.
 */

interface SetRow {
  id: string;
  user_id: string;
  course_id: string;
  topic_ids: string[];
  material_ids: string[];
  types: ExerciseType[];
  difficulty: Difficulty;
  count: number;
  from_message_id: string | null;
  stop_at: string | null;
  status: ExerciseSetStatus;
  written: number;
  checked: number;
  deleted_at: string | null;
}

/** Exercises written and checked per AI call. */
export const BATCH = 5;
/** Pages given to one call, in characters. */
const BATCH_CHARS = 24_000;
const PAGE_CHARS = 6_000;
/** Batches per missing exercise before giving up: some exercises fail their checks. */
const TRIES_PER_BATCH = 3;

const EXERCISE_FIELDS = [
  'created_at', 'course_id', 'set_id', 'topic_id', 'type', 'difficulty', 'prompt', 'options', 'solution', 'rubric', 'points',
  'source_page_ids', 'status',
];

function notEnough(ready: number): string {
  return ready === 0
    ? 'The AI could not write exercises that pass the checks from these pages.'
    : 'Not all exercises passed the checks. The AI could not write enough correct ones from these pages.';
}

/** The set could not be completed; the message is for the user (E10). */
export class SetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SetError';
  }
}

async function loadSet(ctx: WorkContext, id: string): Promise<SetRow | null> {
  const r = await ctx.db.query<SetRow>(
    `select id, user_id, course_id, topic_ids, material_ids, types, difficulty, count, from_message_id, stop_at, status,
            written, checked, deleted_at
       from exercise_sets where id = $1`,
    [id],
  );
  const row = r.rows[0];
  return row && !row.deleted_at ? row : null;
}

async function setProgress(ctx: WorkContext, set: SetRow, fields: Record<string, unknown>): Promise<void> {
  await serverUpdate(ctx.db, 'exercise_sets', { id: set.id }, fields);
  ctx.notify(set.user_id);
}

async function readyCount(ctx: WorkContext, setId: string): Promise<number> {
  const r = await ctx.db.query<{ n: number }>(`select count(*)::int as n from exercises where set_id = $1 and deleted_at is null`, [setId]);
  return r.rows[0]!.n;
}

/** Step 3: the pages the exercises may come from (only ticked files, rule 3). */
async function pagesFor(ctx: WorkContext, set: SetRow): Promise<(PageForExercise & { id: string })[]> {
  if (set.from_message_id) {
    // A8: the pages of the answer's sources.
    const r = await ctx.db.query<{ id: string; file: string; page_number: number; text: string }>(
      `select p.id, m.name as file, p.page_number, p.text
         from messages a
         cross join lateral jsonb_array_elements(a.sources) s
         join pages p on p.id = (s->>'page_id')::uuid
         join materials m on m.id = p.material_id
        where a.id = $1 and a.user_id = $2 and p.deleted_at is null and m.deleted_at is null
        group by p.id, m.name, p.page_number, p.text
        order by m.name, p.page_number`,
      [set.from_message_id, set.user_id],
    );
    return r.rows.map((p, i) => ({ ...p, ref: `P${i + 1}` }));
  }
  const all = await ctx.db.query<{ id: string; file: string; page_number: number; text: string; topic_ids: string[] }>(
    `select p.id, m.name as file, p.page_number, p.text, p.topic_ids
       from pages p join materials m on m.id = p.material_id
      where p.user_id = $1 and p.course_id = $2 and p.material_id = any($3::uuid[]) and p.deleted_at is null
        and m.deleted_at is null and length(trim(p.text)) > 0
      order by m.name, p.page_number`,
    [set.user_id, set.course_id, set.material_ids],
  );
  let rows = all.rows;
  if (set.topic_ids.length) {
    // The pages matched to the chosen topics; if none are matched yet, all pages of the files.
    const onTopic = rows.filter((p) => p.topic_ids.some((t) => set.topic_ids.includes(t)));
    if (onTopic.length) rows = onTopic;
  }
  return rows.map((p, i) => ({ id: p.id, file: p.file, page_number: p.page_number, text: p.text.slice(0, PAGE_CHARS), ref: `P${i + 1}` }));
}

/**
 * The pages for one batch. Large material is cut into windows of neighbouring pages that fit one
 * call; the windows are taken in a mixed order (fixed per set), so the batches of a set cover the
 * whole material instead of only its first file.
 */
export function batchPages<T extends { text: string }>(pages: T[], batch: number, seed: string): T[] {
  const total = pages.reduce((sum, p) => sum + p.text.length, 0);
  if (total <= BATCH_CHARS) return pages;
  const windows: T[][] = [];
  let current: T[] = [];
  let chars = 0;
  for (const page of pages) {
    if (current.length > 0 && chars + page.text.length > BATCH_CHARS) {
      windows.push(current);
      current = [];
      chars = 0;
    }
    current.push(page);
    chars += page.text.length;
  }
  if (current.length) windows.push(current);
  return windows[mixed(windows.length, seed)[batch % windows.length]!]!;
}

/** 0 … n-1 in an order that depends only on the seed. */
function mixed(n: number, seed: string): number[] {
  let state = [...seed].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const k = Math.floor(next() * (i + 1));
    [order[i], order[k]] = [order[k]!, order[i]!];
  }
  return order;
}

export async function createSet(ctx: WorkContext, job: JobRow): Promise<JobOutcome> {
  let set = await loadSet(ctx, job.set_id!);
  if (!set) return 'done';
  if (set.stop_at) {
    await setProgress(ctx, set, { status: 'stopped' });
    return 'done';
  }
  const course = await ctx.db.query<{ language: string }>('select language from courses where id = $1 and user_id = $2', [set.course_id, set.user_id]);
  const topics = await ctx.db.query<{ id: string; name: string }>(
    `select id, name from topics where course_id = $1 and user_id = $2 and deleted_at is null
       and (cardinality($3::uuid[]) = 0 or id = any($3::uuid[])) order by position`,
    [set.course_id, set.user_id, set.topic_ids],
  );
  const pages = await pagesFor(ctx, set);
  if (pages.length === 0) throw new SetError('The ticked files have no pages with text yet.');
  await setProgress(ctx, set, { status: 'running', files_read: true, error: null });

  const topicIds = topics.rows.map((t) => t.id);
  let ready = await readyCount(ctx, set.id);
  if (ready >= set.count) {
    await setProgress(ctx, set, { status: 'done', ready, error: null });
    return 'done';
  }
  // Some exercises fail their checks; after this many batches without enough, the set fails.
  const maxBatches = Math.ceil(set.count / BATCH) * TRIES_PER_BATCH;
  if (job.progress >= maxBatches) throw new SetError(notEnough(ready));

  // One batch per run: then other waiting work comes first, and the set continues after it.
  const want = Math.min(BATCH, set.count - ready);
  const slots = Array.from({ length: want }, (_, i): ExerciseType | 'any' => (set!.types.length ? set!.types[(ready + i) % set!.types.length]! : 'any'));
  // Batches of an earlier run (before Stop or a failure) count too, so a retry reads other pages.
  const given = batchPages(pages, Math.floor(set.written / BATCH), set.id).map((p, i) => ({ ...p, ref: `P${i + 1}` }));
  const refs = given.map((p) => p.ref);
  const avoid = (
    await ctx.db.query<{ prompt: string }>(
      `select prompt from exercises where course_id = $1 and user_id = $2 and deleted_at is null order by created_at desc limit 40`,
      [set.course_id, set.user_id],
    )
  ).rows.map((e) => e.prompt.split('\n')[0]!);

  // Step 4: write.
  const result = await ctx.ai.structured(
    set.user_id,
    'exercises',
    writeRequest({ pages: given, slots, difficulty: set.difficulty, topics: topics.rows, avoid, courseLanguage: course.rows[0]?.language ?? 'material' }),
    writeSchema(refs, topicIds),
  );
  // Step 5: reject missing fields and unknown pages.
  const valid = result.exercises
    .slice(0, want)
    .map((w) => validateWritten(w, { refs, topicIds, types: set!.types.length ? set!.types : null }))
    .filter((v): v is CheckedFields => !('rejected' in v));
  const written = set.written + Math.min(result.exercises.length, want);
  await setProgress(ctx, set, { written });

  if (valid.length > 0) {
    // Steps 6 and 7: a second call checks every exercise.
    const toCheck: ExerciseToCheck[] = valid.map((e, i) => ({
      id: `E${i + 1}`,
      type: e.type,
      prompt: e.prompt,
      options: e.options,
      model_answer: 'answer' in e.solution ? e.solution.answer : null,
      rubric: e.type === 'open_text' || e.type === 'code' ? e.rubric : null,
    }));
    const check = await ctx.ai.structured(set.user_id, 'exercises', checkRequest(given, toCheck), checkSchema(toCheck.map((e) => e.id)));
    const passed = valid.filter((e, i) => passesCheck(e, check.results.find((r) => r.id === `E${i + 1}`)));
    const keep = passed.slice(0, set.count - ready);
    await saveExercises(ctx, set, keep, given);
    ready += keep.length;
    await setProgress(ctx, set, { checked: set.checked + valid.length, ready });
  }

  if (ready < set.count) {
    if (job.progress + 1 >= maxBatches) throw new SetError(notEnough(ready));
    return 'queued';
  }
  await setProgress(ctx, set, { status: 'done', ready, error: null });
  return 'done';
}

async function saveExercises(
  ctx: WorkContext,
  set: SetRow,
  exercises: CheckedFields[],
  pages: (PageForExercise & { id: string })[],
): Promise<void> {
  if (exercises.length === 0) return;
  await transaction(ctx.db, async (tx) => {
    await lockChanges(tx);
    for (const e of exercises) {
      const now = new Date().toISOString();
      const pageIds = e.source_refs.map((ref) => pages.find((p) => p.ref === ref)!.id);
      await tx.query(
        `insert into exercises (id, user_id, course_id, set_id, topic_id, type, difficulty, prompt, options, solution, rubric, points,
                                source_page_ids, status, created_at, updated_at, field_times)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'ready', $14, $14, $15)`,
        [
          randomUUID(),
          set.user_id,
          set.course_id,
          set.id,
          e.topic_id,
          e.type,
          set.difficulty,
          e.prompt,
          e.options ? JSON.stringify(e.options) : null,
          JSON.stringify(e.solution),
          JSON.stringify(e.rubric),
          e.points,
          pageIds,
          now,
          serverStamps(EXERCISE_FIELDS, now),
        ],
      );
    }
  });
}

/** The visible state of a set whose job stopped with an error (E10). */
export async function setFailed(ctx: WorkContext, job: JobRow, status: ExerciseSetStatus, error: string | null): Promise<void> {
  const set = await loadSet(ctx, job.set_id!);
  if (!set) return;
  await setProgress(ctx, set, { status, error, ready: await readyCount(ctx, set.id) });
}
