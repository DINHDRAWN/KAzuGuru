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
};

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
