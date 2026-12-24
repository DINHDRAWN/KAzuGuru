import Dexie, { type EntityTable } from 'dexie';
import {
  newId,
  nowIso,
  stamp,
  type ActivityEntry,
  type AiBudget,
  type FieldTimes,
  type Attempt,
  type Exam,
  type ExamRun,
  type Exercise,
  type ExerciseSet,
  type Material,
  type Message,
  type OutboxEntry,
  type Page,
  type Summary,
  type SyncedTable,
} from '@kazuguru/shared';
import type { Course, Topic } from '@kazuguru/shared';

/** Small facts about this device and its connection, stored as key/value rows. */
export interface MetaRow {
  key: string;
  value: unknown;
}

/** A file waiting on this device until the server has all of it (C2). Never synced. */
export interface UploadRow {
  /** The id of the material record. */
  id: string;
  file: Blob;
  /** Bytes the server has confirmed. */
  sent: number;
}

/** E6: the photo of a handwritten answer, kept on this device. Sent once the attempt is on the server. */
export interface PhotoRow {
  /** The id of the attempt. */
  id: string;
  photo: Blob;
  sent: boolean;
}

/**
 * The fields of each table that this device changes and that carry a change time (SPEC, Data
 * model: field_times). Fields set only by the server get their times from the server.
 */
export const STAMPED_FIELDS = {
  courses: ['created_at', 'name', 'language', 'exam_date', 'icon', 'color', 'archived', 'deleted_at'],
  topics: ['created_at', 'course_id', 'name', 'position', 'deleted_at'],
  activity: ['created_at', 'event', 'is_problem', 'detail', 'happened_at'],
  materials: ['created_at', 'course_id', 'name', 'kind', 'topic_ids', 'size', 'mime', 'deleted_at'],
  pages: [],
  ai_budgets: ['limit_eur'],
  messages: ['created_at', 'course_id', 'conversation_id', 'role', 'text', 'material_ids', 'page_id', 'saved', 'deleted_at'],
  exercise_sets: ['created_at', 'course_id', 'kind', 'title', 'duration_minutes', 'total_points', 'topic_ids', 'material_ids', 'types', 'difficulty', 'count', 'from_message_id', 'from_summary_id', 'stop_at', 'retry_at', 'deleted_at'],
  exercises: ['status'],
  attempts: ['created_at', 'exercise_id', 'course_id', 'exam_run_id', 'answer', 'has_photo', 'self_score', 'override_score', 'grading_status', 'max_points'],
  exams: ['title', 'deleted_at'],
  exam_runs: ['created_at', 'exam_id', 'course_id', 'started_at', 'draft_answers', 'handed_in_at'],
  summaries: ['saved', 'stop_at', 'retry_at', 'deleted_at'],
} as const satisfies Record<SyncedTable, readonly string[]>;

/**
 * The local database. Screens read from and write to it, never to the server (rule 1).
 * New versions add tables or fields; existing data stays.
 */
export class KazuguruDb extends Dexie {
  courses!: EntityTable<Course, 'id'>;
  topics!: EntityTable<Topic, 'id'>;
  outbox!: EntityTable<OutboxEntry, 'seq'>;
  activity!: EntityTable<ActivityEntry, 'id'>;
  meta!: EntityTable<MetaRow, 'key'>;
  materials!: EntityTable<Material, 'id'>;
  pages!: EntityTable<Page, 'id'>;
  ai_budgets!: EntityTable<AiBudget, 'id'>;
  uploads!: EntityTable<UploadRow, 'id'>;
  messages!: EntityTable<Message, 'id'>;
  exercise_sets!: EntityTable<ExerciseSet, 'id'>;
  exercises!: EntityTable<Exercise, 'id'>;
  attempts!: EntityTable<Attempt, 'id'>;
  photos!: EntityTable<PhotoRow, 'id'>;
  exams!: EntityTable<Exam, 'id'>;
  exam_runs!: EntityTable<ExamRun, 'id'>;
  summaries!: EntityTable<Summary, 'id'>;

  constructor(name = 'kazuguru') {
    super(name);
    this.version(1).stores({
      courses: 'id, updated_at',
      topics: 'id, course_id, [course_id+position]',
      outbox: '++seq, change_id, table, record_id',
    });
    // Milestone 2: change times per field, the activity log and sync state.
    this.version(2)
      .stores({
        activity: 'id, happened_at',
        meta: 'key',
      })
      .upgrade(async (tx) => {
        const device = deviceId();
        for (const table of ['courses', 'topics'] as const) {
          await tx
            .table(table)
            .toCollection()
            .modify((record: Course | Topic) => {
              if (record.field_times) return;
              const time = stamp(record.updated_at, device);
              record.field_times = Object.fromEntries(STAMPED_FIELDS[table].map((f) => [f, time]));
            });
        }
      });
    // Milestone 3: files, their pages, AI spending, and files waiting to be uploaded.
    this.version(3).stores({
      materials: 'id, course_id',
      pages: 'id, material_id, [material_id+page_number], course_id',
      ai_budgets: 'id, month',
      uploads: 'id',
    });
    // Milestone 4: questions and answers in Ask.
    this.version(4).stores({
      messages: 'id, course_id, [conversation_id+created_at], reply_to',
    });
    // Milestone 5: sets of exercises, exercises, attempts, and photos of handwritten answers.
    this.version(5).stores({
      exercise_sets: 'id, course_id',
      exercises: 'id, course_id, set_id',
      attempts: 'id, exercise_id, course_id',
      photos: 'id',
    });
    // Milestone 6: mock exams and their sittings.
    this.version(6).stores({
      exams: 'id, course_id',
      exam_runs: 'id, exam_id, course_id',
    });
    // Milestone 9: summaries in Ask.
    this.version(7).stores({
      summaries: 'id, course_id, [conversation_id+created_at], reply_to',
    });
  }
}

export const db = new KazuguruDb();

const DEVICE_ID_KEY = 'kazuguru-device-id';
let memoryDeviceId: string | null = null;

/**
 * This device's id. It is kept outside the database, so it stays the same after logging out and
 * the device keeps its name, such as "laptop", on the server.
 */
export function deviceId(): string {
  try {
    const stored = globalThis.localStorage?.getItem(DEVICE_ID_KEY);
    if (stored) return stored;
    const id = newId();
    globalThis.localStorage?.setItem(DEVICE_ID_KEY, id);
    if (globalThis.localStorage) return id;
  } catch {
    // No localStorage (tests): fall through.
  }
  memoryDeviceId ??= newId();
  return memoryDeviceId;
}

/** The time and stamp for a change made now on this device. */
export function changeTime(): { now: string; stamp: string } {
  const now = nowIso();
  return { now, stamp: stamp(now, deviceId()) };
}

/** Field times for the given fields, all changed at `changeStamp`. */
export function stamps(fields: Iterable<string>, changeStamp: string): FieldTimes {
  return Object.fromEntries([...fields].map((f) => [f, changeStamp]));
}

/** Adds the outbox entry for one change. Call only inside a transaction that includes `outbox`. */
export async function recordChange(
  table: SyncedTable,
  recordId: string,
  op: OutboxEntry['op'],
  fields: Record<string, unknown>,
  changedAt: string,
): Promise<void> {
  await db.outbox.add({ change_id: newId(), table, record_id: recordId, op, fields, changed_at: changedAt });
}

/**
 * Changes fields this device may change, with their change times, and sends them. `shown` are
 * fields shown at once on this device but set by the server, such as "stopped".
 */
export async function change<T extends { field_times: Record<string, string> }>(
  table: Extract<SyncedTable, 'exercise_sets' | 'exercises' | 'attempts' | 'summaries' | 'exams'>,
  id: string,
  fields: Record<string, unknown>,
  shown: Record<string, unknown> = {},
): Promise<void> {
  const store = db.table<T, string>(table);
  await db.transaction('rw', store, db.outbox, async () => {
    const record = await store.get(id);
    if (!record) return;
    const { now, stamp } = changeTime();
    const stamped = Object.keys(fields).filter((f) => (STAMPED_FIELDS[table] as readonly string[]).includes(f));
    await store.update(id, {
      ...fields,
      ...shown,
      updated_at: now,
      field_times: { ...record.field_times, ...stamps(stamped, stamp) },
    } as never);
    await recordChange(table, id, 'update', fields, now);
  });
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

export { nowIso };
