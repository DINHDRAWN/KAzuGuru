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

/** C2: what an uploaded file is. */
export const MATERIAL_KINDS = ['script', 'slides', 'exercise_sheet', 'old_exam', 'notes'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

/**
 * Where a file is on its way (C3). Set by the device while it uploads, then by the server.
 * waiting_for_approval: the estimated cost is large, the user starts it (SPEC, Cost).
 * waiting_for_budget: the monthly AI limit is reached; it continues when there is budget again.
 */
export type MaterialStatus =
  | 'uploading'
  | 'processing'
  | 'waiting_for_approval'
  | 'waiting_for_budget'
  | 'ready'
  | 'failed';

/** What the server is doing with a file, for the progress line. */
export type MaterialStep = 'upload' | 'pages' | 'reading' | 'matching' | 'done';

/** One uploaded file (C2). */
export interface Material extends SyncedRecord {
  course_id: string;
  /** The file name, for example "Script.pdf". */
  name: string;
  kind: MaterialKind;
  /** Topics the file covers; empty means the whole course. */
  topic_ids: string[];
  size: number;
  mime: string;
  status: MaterialStatus;
  step: MaterialStep;
  progress_done: number;
  progress_total: number;
  page_count: number;
  /** Why it failed, in words for the user. */
  error: string | null;
  /** Estimated cost of reading and matching, shown before a large job. */
  estimate_eur: number | null;
  /** Set by the device to start a job that waits for approval. */
  approved_at: string | null;
  /** Set by the device to try a failed file again. */
  retry_at: string | null;
}

/** One page of a file. Made by the server only. */
export interface Page extends SyncedRecord {
  material_id: string;
  course_id: string;
  page_number: number;
  text: string;
  /** The page has an image of the original (PDF pages and images). */
  has_image: boolean;
  /** The text was read from the page image by the AI, because the page had little text. */
  read_by_ai: boolean;
  /** Topics the page covers, matched by the AI from the user's own topics (page_topics). */
  topic_ids: string[];
}

/** C3 purposes of AI calls, as listed on the AI spending screen. */
export const AI_PURPOSES = ['reading', 'exercises', 'mock_exams', 'grading', 'answering'] as const;
export type AiPurpose = (typeof AI_PURPOSES)[number];

/** AI spending of one month (SPEC, Cost). Kept by the server; the device may change only the limit. */
export interface AiBudget extends SyncedRecord {
  /** YYYY-MM */
  month: string;
  limit_eur: number;
  spent_eur: number;
  spent_by_purpose: Record<AiPurpose, number>;
}

export type SyncedTable = 'courses' | 'topics' | 'activity' | 'materials' | 'pages' | 'ai_budgets';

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
