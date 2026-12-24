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

/** C6: the icons a course can have; a new course starts with the book. */
export const COURSE_ICONS = ['book', 'code', 'network', 'scales', 'maths', 'flask', 'chart', 'globe', 'speech', 'chip'] as const;
export type CourseIcon = (typeof COURSE_ICONS)[number];

/** C6: the colours a course can have, in the order new courses take them. Red is never one (V3). */
export const COURSE_COLORS = ['blue', 'teal', 'green', 'yellow', 'violet', 'pink', 'grey'] as const;
export type CourseColor = (typeof COURSE_COLORS)[number];

export interface Course extends SyncedRecord {
  name: string;
  language: CourseLanguage;
  exam_date: string | null;
  /** C6. A course made by an app from before milestone 10 gets both from the server. */
  icon?: CourseIcon | null;
  color?: CourseColor | null;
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
export const AI_PURPOSES = ['reading', 'exercises', 'mock_exams', 'grading', 'answering', 'summaries'] as const;
export type AiPurpose = (typeof AI_PURPOSES)[number];

/** AI spending of one month (SPEC, Cost). Kept by the server; the device may change only the limit. */
export interface AiBudget extends SyncedRecord {
  /** YYYY-MM */
  month: string;
  limit_eur: number;
  spent_eur: number;
  spent_by_purpose: Record<AiPurpose, number>;
}

/** One source of an answer (A2): the page and the passage quoted from it, checked by the server (A4). */
export interface MessageSource {
  number: number;
  page_id: string;
  quote: string;
}

/**
 * How a question ended (A5). answered: with at least one checked source; not_answered: the ticked
 * files do not answer it; failed: the AI could not be reached or used.
 */
export type MessageOutcome = 'answered' | 'not_answered' | 'failed';

/**
 * A question (role user, written on the device) or its answer (role assistant, written by the
 * server) in Ask. Questions and answers of one conversation share conversation_id (A6).
 */
export interface Message extends SyncedRecord {
  course_id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  /**
   * A question: its text. An answer: its statements, each followed by its source numbers in
   * brackets, for example "… change together [1]." Not answered: what the files do not cover;
   * failed: the reason, in words for the user.
   */
  text: string;
  /** The files ticked for the question (A1); an answer repeats those it searched (A5). */
  material_ids: string[];
  /** "Ask about this page": the page the question is about, always given to the AI. */
  page_id: string | null;
  /** An answer: the id of its question. */
  reply_to: string | null;
  outcome: MessageOutcome | null;
  sources: MessageSource[];
  /** A7: kept under Saved, readable offline. */
  saved: boolean;
}

/** A question may be this long. */
export const QUESTION_MAX_LENGTH = 2000;

/** E2: the kinds of exercise. */
/** The types the AI writes. */
export const EXERCISE_TYPES = ['multiple_choice', 'numeric', 'open_text', 'code'] as const;
/** E2, S7: flashcards are made on the device from a summary's terms, never by the AI. */
export type ExerciseType = (typeof EXERCISE_TYPES)[number] | 'flashcard';

export const DIFFICULTIES = ['easy', 'exam', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Where creating a set is (E9, E10). */
export type ExerciseSetStatus = 'queued' | 'running' | 'waiting_for_budget' | 'done' | 'stopped' | 'failed';

/**
 * A request for exercises (E1) and its progress (E9). Written by the device; the server fills in
 * the progress. "Make exercise" from an answer (A8) is a set of one, made from that answer's pages.
 */
export interface ExerciseSet extends SyncedRecord {
  course_id: string;
  /** practice: exercises to practise; exam: the questions of a mock exam (M1). */
  kind: 'practice' | 'exam';
  /** A mock exam: its time and its total points (M1). */
  duration_minutes: number | null;
  total_points: number | null;
  /** Empty: the whole course. */
  topic_ids: string[];
  /** The ticked files; the AI reads only these (E1, rule 3). */
  material_ids: string[];
  /** E11: the name in the course's list of sets, which the user can change ("Exercises 3"); null for a mock exam's set. */
  title?: string | null;
  /** Empty: any type. */
  types: ExerciseType[];
  difficulty: Difficulty;
  count: number;
  /** A8: the answer whose sources the exercise is made from. */
  from_message_id: string | null;
  /** S7: the summary whose terms became these flashcards; made on the device, without AI. */
  from_summary_id?: string | null;
  /** Set by the device: Stop keeps the finished exercises (E9). */
  stop_at: string | null;
  /** Set by the device: create the missing ones (E10). */
  retry_at: string | null;
  status: ExerciseSetStatus;
  /** Files read, exercises written and checked, exercises ready. */
  files_read: boolean;
  written: number;
  checked: number;
  ready: number;
  /** Why it failed, in words for the user. */
  error: string | null;
}

export interface MultipleChoiceSolution {
  /** Index of the correct option. */
  correct: number;
  explanation: string;
}

export interface NumericSolution {
  value: number;
  /** The largest accepted difference from value. */
  tolerance: number;
  unit: string | null;
  explanation: string;
}

export interface TextSolution {
  /** A model answer: open text, or code. */
  answer: string;
  explanation: string;
  /** Code only: the language, for example "Python". */
  language?: string | null;
}

/** S7: a flashcard's back: the definition, and where it comes from. */
export interface FlashcardSolution {
  definition: string;
  explanation: string;
  /** The summary and its section, shown above the card. */
  summary_title: string;
  section: string;
  /** The quote of its source, on the page in source_page_ids. */
  quote: string;
}

export interface RubricItem {
  points: number;
  criterion: string;
}

/** One exercise with its model solution, points scheme and source pages (E3; SPEC, Exercise format). */
export interface Exercise extends SyncedRecord {
  course_id: string;
  set_id: string;
  topic_id: string | null;
  type: ExerciseType;
  difficulty: Difficulty;
  /** The first line is the exercise's short title; the rest is the task. */
  prompt: string;
  /** Multiple choice only. */
  options: string[] | null;
  solution: MultipleChoiceSolution | NumericSolution | TextSolution | FlashcardSolution;
  rubric: RubricItem[];
  points: number;
  source_page_ids: string[];
  /** ready, or reported: reported as wrong, out of practice and statistics (E7). */
  status: 'ready' | 'reported';
}

/** What the user answered. Fixed once the attempt exists. */
export type AttemptAnswer =
  | { choice: number }
  | { value: number | null; working: string }
  | { text: string }
  | { code: string }
  /** E2: a flashcard, graded by the user: "Knew it" or "Not yet". */
  | { knew: boolean };

export type GradingStatus = 'graded_on_device' | 'self_graded' | 'waiting_for_ai' | 'graded_by_ai';

/** The AI's grade: points per criterion and the part of the answer that earned them (E5). */
export interface AttemptFeedback {
  /** A short verdict, for example "Good case, one gap". */
  summary: string;
  criteria: { criterion: string; points: number; max: number; quote: string; comment: string }[];
  /** The AI could not read the photo, or is not sure; it says so instead of guessing. */
  unreadable: boolean;
  unsure: boolean;
  /** Set if grading failed: the reason, in words for the user. */
  error: string | null;
}

/** One answer to one exercise. Attempts are only added, never overwritten (sync rule 4). */
export interface Attempt extends SyncedRecord {
  exercise_id: string;
  course_id: string;
  /** From milestone 6: the mock exam sitting. */
  exam_run_id: string | null;
  answer: AttemptAnswer;
  /** E6: a photo of a handwritten answer was taken; it is on the mini PC once uploaded. */
  has_photo: boolean;
  self_score: number | null;
  ai_score: number | null;
  /** E8: points set by hand. */
  override_score: number | null;
  feedback: AttemptFeedback | null;
  grading_status: GradingStatus;
  max_points: number;
}

/** A mock exam (M1): its questions are the exercises of its set, in order. Made by the server. */
export interface Exam extends SyncedRecord {
  course_id: string;
  /** The set that made it; the exam has the same id. */
  set_id: string;
  title: string;
  duration_minutes: number;
  total_points: number;
  exercise_ids: string[];
}

/** What a sitting holds until it is handed in: the answers so far and the questions marked for review. */
export interface ExamDraft {
  answers: Record<string, AttemptAnswer>;
  marked: string[];
}

/**
 * One sitting of a mock exam. Answers are saved in draft_answers after every change and become
 * attempts when the exam is handed in (SPEC, Data model).
 */
export interface ExamRun extends SyncedRecord {
  exam_id: string;
  course_id: string;
  started_at: string;
  draft_answers: ExamDraft;
  handed_in_at: string | null;
}

/** S2: writing while batches are read; ready, stopped by the user, or failed. */
export type SummaryStatus = 'writing' | 'ready' | 'stopped' | 'failed';

/** One entry of a summary: an optional term, a short text, and its source numbers (S3). */
export interface SummaryEntry {
  term: string | null;
  text: string;
  sources: number[];
}

export interface SummarySection {
  heading: string;
  entries: SummaryEntry[];
}

/**
 * A summary written in Ask (S1–S6). It answers a question: reply_to is that question, which gets
 * no answer in messages. Only the server writes summaries; a device can save, stop, continue and
 * delete them.
 */
export interface Summary extends SyncedRecord {
  course_id: string;
  conversation_id: string;
  reply_to: string;
  title: string;
  material_ids: string[];
  status: SummaryStatus;
  pages_total: number;
  pages_read: number;
  /** The batch being read, as positions in the pages to read: "Reading pages 41–80 of 112". */
  reading_from: number | null;
  reading_to: number | null;
  /** Pages whose batch failed twice (S6). */
  missing_pages: string[];
  sections: SummarySection[];
  sources: MessageSource[];
  /** S5: saved automatically, listed with the saved answers. */
  saved: boolean;
  /** Why it failed, in words for the user. */
  error: string | null;
  /** Set by the device: Stop keeps the finished part (S2). */
  stop_at: string | null;
  /** Set by the device: read the pages that are left or missing (S6). */
  retry_at: string | null;
}

export type SyncedTable =
  | 'courses'
  | 'topics'
  | 'activity'
  | 'materials'
  | 'pages'
  | 'ai_budgets'
  | 'messages'
  | 'exercise_sets'
  | 'exercises'
  | 'attempts'
  | 'exams'
  | 'exam_runs'
  | 'summaries';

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
