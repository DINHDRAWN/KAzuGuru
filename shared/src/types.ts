/**
 * Record types shared by app and server. Field names follow the data model in docs/SPEC.md.
 * Timestamps are ISO 8601 strings in UTC; dates without a time (exam_date) are YYYY-MM-DD.
 */

/** Fields every table has (SPEC, Data model). */
export interface BaseRecord {
  /** Created where the record is created (sync rule 1). */
  id: string;
  /** Empty until the first login (milestone 2). */
  user_id: string | null;
  created_at: string;
  updated_at: string;
  /** Records are deleted softly so the deletion can be synced. */
  deleted_at: string | null;
}

/** "material" means: the language of the course material. */
export const COURSE_LANGUAGES = ['material', 'de', 'en'] as const;
export type CourseLanguage = (typeof COURSE_LANGUAGES)[number];

export interface Course extends BaseRecord {
  name: string;
  language: CourseLanguage;
  exam_date: string | null;
  archived: boolean;
}

export interface Topic extends BaseRecord {
  course_id: string;
  name: string;
  /** Sort order within the course; unique per course, gaps are allowed. */
  position: number;
}

export type SyncedTable = 'courses' | 'topics';

/**
 * One local change waiting to reach the server (sync rule 2). It names the changed fields and
 * when they changed, so the server can let the newest change win field by field (sync rule 5).
 */
export interface OutboxEntry {
  /** Local order of changes; assigned by the device database. */
  seq?: number;
  /** Unique per change, so sending it twice has no effect (sync rule 6). */
  change_id: string;
  table: SyncedTable;
  record_id: string;
  op: 'create' | 'update';
  fields: Record<string, unknown>;
  changed_at: string;
}
