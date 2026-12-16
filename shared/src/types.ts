/**
 * Record types shared by app and server. Field names follow the data model in docs/SPEC.md.
 * Timestamps are ISO 8601 strings in UTC; dates without a time (exam_date) are YYYY-MM-DD.
 */

/** Fields every table has (SPEC, Data model). */
export interface BaseRecord {
  /** Created where the record is created (sync rule 1). */
  id: string;
  /** Empty until the record has reached the server. */
  user_id: string | null;
  created_at: string;
  updated_at: string;
  /** Records are deleted softly so the deletion can be synced. */
  deleted_at: string | null;
}

/** For each field, the stamp of its last change (see `stamp` in sync.ts). */
export type FieldTimes = Record<string, string>;

export interface SyncedRecord extends BaseRecord {
  field_times: FieldTimes;
}

/** "material" means: the language of the course material. */
export const COURSE_LANGUAGES = ['material', 'de', 'en'] as const;
export type CourseLanguage = (typeof COURSE_LANGUAGES)[number];

export interface Course extends SyncedRecord {
  name: string;
  language: CourseLanguage;
  exam_date: string | null;
  archived: boolean;
}

export interface Topic extends SyncedRecord {
  course_id: string;
  name: string;
  /** Sort order within the course; unique per course, gaps are allowed. */
  position: number;
}

/** One line of the activity log (L1). */
export interface ActivityEntry extends SyncedRecord {
  event: string;
  is_problem: boolean;
  /** Empty for the server. */
  device_id: string | null;
  /** Filled in by the server; empty until the entry has been sent. */
  device_name: string | null;
  detail: string | null;
  happened_at: string;
}

export type SyncedTable = 'courses' | 'topics' | 'activity';

/**
 * One local change waiting to reach the server (sync rule 2). It names the changed fields and
 * when they changed, so the server can let the newest change win field by field (sync rule 5).
 */
export interface OutboxEntry {
  /** Local order of changes; assigned by the device database. */
  seq?: number;
  /** Unique per change. */
  change_id: string;
  table: SyncedTable;
  record_id: string;
  op: 'create' | 'update';
  fields: Record<string, unknown>;
  changed_at: string;
}

/** The kinds of device, used to name a device automatically (L4). */
export const DEVICE_KINDS = ['iphone', 'ipad', 'android', 'laptop'] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];
