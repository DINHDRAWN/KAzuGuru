/**
 * The sync rules (SPEC, Sync rules) as code shared by app and server.
 *
 * Every change carries the time it was made on its device. For each field the newest change wins
 * (rule 5). Applying the same change twice has no effect, because it is not newer than itself
 * (rule 6).
 */
import type { FieldTimes, SyncedTable } from './types.ts';

/**
 * The stamp of a change: its device time, then the device id. Stamps compare as plain strings:
 * a later time wins, and within the same millisecond the device id decides.
 */
export function stamp(changedAt: string, deviceId: string): string {
  return `${changedAt}#${deviceId}`;
}

export interface MergeResult<T> {
  record: T;
  /** False if no field was newer, for example when the same change arrives twice. */
  changed: boolean;
}

/**
 * Applies the fields of one change to a record, keeping for every field whichever value is newer.
 * `fieldTimes` of the record are updated with the stamps of the fields that were taken.
 */
export function mergeFields<T extends { field_times: FieldTimes }>(
  record: T,
  fields: Record<string, unknown>,
  changeStamp: string,
): MergeResult<T> {
  const next: Record<string, unknown> & { field_times: FieldTimes } = { ...record, field_times: { ...record.field_times } };
  let changed = false;
  for (const [field, value] of Object.entries(fields)) {
    const current = record.field_times[field];
    if (current !== undefined && current >= changeStamp) continue;
    next[field] = value;
    next.field_times[field] = changeStamp;
    changed = true;
  }
  return { record: next as T, changed };
}

/**
 * Merges a whole record from elsewhere into a local one: for each field, the newer value wins.
 * Used by a device for records it fetches from the server.
 */
export function mergeRecords<T extends { field_times: FieldTimes }>(local: T, incoming: T): MergeResult<T> {
  const next: Record<string, unknown> & { field_times: FieldTimes } = { ...local, field_times: { ...local.field_times } };
  const source: Record<string, unknown> = incoming;
  let changed = false;
  for (const [field, incomingStamp] of Object.entries(incoming.field_times)) {
    const localStamp = local.field_times[field];
    if (localStamp !== undefined && localStamp >= incomingStamp) continue;
    next[field] = source[field];
    next.field_times[field] = incomingStamp;
    changed = true;
  }
  return { record: next as T, changed };
}

/** Activity events a device may report. Only these reach the log, so nothing private does (L5). */
export const DEVICE_EVENTS = {
  'sync failed': { problem: true, detail: true },
  'course deleted': { problem: false, detail: true },
  'file deleted': { problem: false, detail: true },
  'data exported': { problem: false, detail: false },
} as const;
export type DeviceEvent = keyof typeof DEVICE_EVENTS;

/** Fields a new record must have. */
export const REQUIRED_ON_CREATE: Record<SyncedTable, string[]> = {
  courses: ['created_at', 'name', 'language', 'exam_date', 'archived'],
  topics: ['created_at', 'course_id', 'name', 'position'],
  activity: ['created_at', 'event', 'is_problem', 'detail', 'happened_at'],
  materials: ['created_at', 'course_id', 'name', 'kind', 'topic_ids', 'size', 'mime'],
  // Made by the server only: a device cannot create these.
  pages: ['server only'],
  ai_budgets: ['server only'],
  // A device writes questions; answers come from the server.
  messages: ['created_at', 'course_id', 'conversation_id', 'role', 'text', 'material_ids', 'page_id'],
  exercise_sets: ['created_at', 'course_id', 'kind', 'topic_ids', 'material_ids', 'types', 'difficulty', 'count', 'from_message_id'],
  exams: ['server only'],
  exam_runs: ['created_at', 'exam_id', 'course_id', 'started_at', 'draft_answers'],
  // The AI's exercises are written by the server; a device makes only flashcards (S7).
  exercises: ['created_at', 'course_id', 'set_id', 'topic_id', 'type', 'difficulty', 'prompt', 'options', 'solution', 'rubric', 'points', 'source_page_ids', 'status'],
  attempts: ['created_at', 'exercise_id', 'course_id', 'exam_run_id', 'answer', 'has_photo', 'grading_status', 'max_points'],
  // Summaries are written by the server only (S1).
  summaries: ['server only'],
};

/** Fields a device may still change in a record after creating it; other fields stay as created. */
export const CHANGEABLE_LATER: Partial<Record<SyncedTable, string[]>> = {
  // A question and its answer stay as they were asked and checked; only saving and deleting change.
  messages: ['saved', 'deleted_at'],
  // E9, E10: stop creating, or create the missing ones.
  exercise_sets: ['title', 'stop_at', 'retry_at', 'deleted_at'],
  // E11, M6: a set or a mock exam is renamed or deleted; its exercises go with it (the server does that).
  exams: ['title', 'deleted_at'],
  exercises: ['status'],
  // An answer stays as given (SPEC, Data model); only its score can be added or changed (E8).
  attempts: ['self_score', 'override_score', 'grading_status'],
  // Answers change until the exam is handed in; then they become attempts (SPEC, Data model).
  exam_runs: ['draft_answers', 'handed_in_at'],
  // S2, S5, S6: keep under Saved, stop, read what is left, delete.
  summaries: ['saved', 'stop_at', 'retry_at', 'deleted_at'],
};

/** C2: files that can be added, and their size limit. */
export const UPLOAD_TYPES: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'text/plain': ['.txt'],
  'text/markdown': ['.md', '.markdown'],
};
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
/** E1: at most this many exercises in one set; 50 is the course download's default. */
export const MAX_SET_SIZE = 50;
/** M1: a mock exam's limits. */
export const EXAM_MINUTES = { min: 10, max: 240 } as const;
export const EXAM_POINTS = { min: 5, max: 200 } as const;
/** An answer, text or code, may be this long. */
export const ANSWER_MAX_LENGTH = 20_000;
/** E6: a photo of a handwritten answer may be this large. */
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
/** Uploads go in pieces of this size, so an interrupted upload continues where it stopped. */
export const UPLOAD_CHUNK_BYTES = 1024 * 1024;

/** The type of a file from its name, or null if it cannot be added. */
export function uploadType(fileName: string): string | null {
  const lower = fileName.toLowerCase();
  for (const [mime, endings] of Object.entries(UPLOAD_TYPES)) if (endings.some((e) => lower.endsWith(e))) return mime;
  return null;
}

/** SPEC, Cost: a warning at 80% of the monthly limit, a stop at 100%. */
export const AI_WARNING_SHARE = 0.8;
/** SPEC, Cost: a job estimated above this asks before it starts. */
export const LARGE_JOB_EUR = 0.5;

export const PUSH_LIMIT = 500;
export const PULL_LIMIT = 500;

export interface PushResponse {
  /** Changes the server has stored or already had; they may leave the outbox (rule 6). */
  confirmed: string[];
  /** Changes the server refused, with the reason. They leave the outbox too, so they cannot block it. */
  rejected: { change_id: string; reason: string }[];
}

export interface PulledRecord {
  table: SyncedTable;
  record: Record<string, unknown> & { id: string; field_times: FieldTimes };
}

export interface PullResponse {
  records: PulledRecord[];
  /** Pass as `after` next time. */
  cursor: string;
  more: boolean;
}

export interface SessionInfo {
  account: { id: string; login: string };
  device: { id: string; name: string };
}
