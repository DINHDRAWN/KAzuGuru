/**
 * Checks of everything a device sends to the server. Used by the server; the app only needs the
 * types, so this file (and zod) stays out of the app.
 */
import { z } from 'zod';
import { ANSWER_MAX_LENGTH, DEVICE_EVENTS, EXAM_MINUTES, EXAM_POINTS, MAX_SET_SIZE, MAX_UPLOAD_BYTES, PUSH_LIMIT, UPLOAD_TYPES, type DeviceEvent } from './sync.ts';
import {
  COURSE_COLORS,
  COURSE_ICONS,
  COURSE_LANGUAGES,
  DEVICE_KINDS,
  DIFFICULTIES,
  EXERCISE_TYPES,
  MATERIAL_KINDS,
  QUESTION_MAX_LENGTH,
  type SyncedTable,
} from './types.ts';
import { isDateOnly, MIN_PASSWORD_LENGTH, NAME_MAX_LENGTH } from './validation.ts';

const iso = z.iso.datetime({ offset: true });
const name = z.string().trim().min(1).max(NAME_MAX_LENGTH);
const dateOnly = z.string().refine(isDateOnly, 'Not a date');

const attemptAnswer = z.union([
  z.object({ choice: z.number().int().min(0).max(20) }).strict(),
  z.object({ value: z.number().finite().nullable(), working: z.string().max(ANSWER_MAX_LENGTH) }).strict(),
  z.object({ text: z.string().max(ANSWER_MAX_LENGTH) }).strict(),
  z.object({ code: z.string().max(ANSWER_MAX_LENGTH) }).strict(),
  z.object({ knew: z.boolean() }).strict(),
]);

/** S7: at most this many flashcards in one set. */
export const MAX_FLASHCARDS = 2_000;

/** For each table: the fields a device may set, and their checks. */
export const WRITABLE_FIELDS = {
  courses: z
    .object({
      created_at: iso,
      name,
      language: z.enum(COURSE_LANGUAGES),
      exam_date: dateOnly.nullable(),
      // C6. Not needed when a course is made, so an app from before milestone 10 can still sync.
      icon: z.enum(COURSE_ICONS),
      color: z.enum(COURSE_COLORS),
      archived: z.boolean(),
      deleted_at: iso.nullable(),
    })
    .partial()
    .strict(),
  topics: z
    .object({
      created_at: iso,
      course_id: z.uuid(),
      name,
      position: z.number().finite(),
      deleted_at: iso.nullable(),
    })
    .partial()
    .strict(),
  activity: z
    .object({
      created_at: iso,
      event: z.enum(Object.keys(DEVICE_EVENTS) as [DeviceEvent, ...DeviceEvent[]]),
      is_problem: z.boolean(),
      detail: z.string().max(NAME_MAX_LENGTH).nullable(),
      happened_at: iso,
    })
    .partial()
    .strict(),
  materials: z
    .object({
      created_at: iso,
      course_id: z.uuid(),
      name: z.string().trim().min(1).max(255),
      kind: z.enum(MATERIAL_KINDS),
      topic_ids: z.array(z.uuid()).max(200),
      size: z.number().int().positive().max(MAX_UPLOAD_BYTES),
      mime: z.enum(Object.keys(UPLOAD_TYPES) as [string, ...string[]]),
      deleted_at: iso.nullable(),
      approved_at: iso.nullable(),
      retry_at: iso.nullable(),
    })
    .partial()
    .strict(),
  // Pages are made by the server; a device changes nothing in them.
  pages: z.object({}).strict(),
  // Of the monthly AI budget, a device may only set the limit (SPEC, Screens: AI spending).
  ai_budgets: z.object({ limit_eur: z.number().min(0).max(1000) }).partial().strict(),
  // A device asks questions (role user only) and saves or deletes answers.
  messages: z
    .object({
      created_at: iso,
      course_id: z.uuid(),
      conversation_id: z.uuid(),
      role: z.literal('user'),
      text: z.string().trim().min(1).max(QUESTION_MAX_LENGTH),
      material_ids: z.array(z.uuid()).min(1).max(200),
      page_id: z.uuid().nullable(),
      saved: z.boolean(),
      deleted_at: iso.nullable(),
    })
    .partial()
    .strict(),
  exercise_sets: z
    .object({
      created_at: iso,
      course_id: z.uuid(),
      kind: z.enum(['practice', 'exam']),
      duration_minutes: z.number().int().min(EXAM_MINUTES.min).max(EXAM_MINUTES.max).nullable(),
      total_points: z.number().int().min(EXAM_POINTS.min).max(EXAM_POINTS.max).nullable(),
      topic_ids: z.array(z.uuid()).max(200),
      material_ids: z.array(z.uuid()).min(1).max(200),
      types: z.array(z.enum(EXERCISE_TYPES)).max(EXERCISE_TYPES.length),
      difficulty: z.enum(DIFFICULTIES),
      count: z.number().int().min(1).max(MAX_FLASHCARDS),
      from_message_id: z.uuid().nullable(),
      from_summary_id: z.uuid().nullable(),
      title: name,
      stop_at: iso.nullable(),
      retry_at: iso.nullable(),
      deleted_at: iso.nullable(),
    })
    .partial()
    .strict()
    // The AI writes at most MAX_SET_SIZE exercises at a time; only flashcards, made here, can be more.
    .refine((set) => set.count === undefined || set.count <= MAX_SET_SIZE || Boolean(set.from_summary_id), {
      message: 'too many exercises',
    }),
  // A device makes flashcards from a summary (S7). The AI's exercises are written by the server only.
  exercises: z
    .object({
      created_at: iso,
      course_id: z.uuid(),
      set_id: z.uuid(),
      topic_id: z.uuid().nullable(),
      type: z.literal('flashcard'),
      difficulty: z.enum(DIFFICULTIES),
      prompt: z.string().trim().min(1).max(500),
      options: z.null(),
      solution: z
        .object({
          definition: z.string().max(2_000),
          explanation: z.string().max(2_000),
          summary_title: z.string().max(200),
          section: z.string().max(200),
          quote: z.string().max(2_000),
        })
        .strict(),
      rubric: z.array(z.object({ points: z.literal(1), criterion: z.string().max(200) }).strict()).length(1),
      points: z.literal(1),
      source_page_ids: z.array(z.uuid()).max(20),
      status: z.enum(['ready', 'reported']),
    })
    .partial()
    .strict(),
  // Mock exams are made by the server; a device renames or deletes them (M6).
  exams: z.object({ title: name, deleted_at: iso.nullable() }).partial().strict(),
  exam_runs: z
    .object({
      created_at: iso,
      exam_id: z.uuid(),
      course_id: z.uuid(),
      started_at: iso,
      draft_answers: z
        .object({ answers: z.record(z.uuid(), attemptAnswer), marked: z.array(z.uuid()).max(MAX_SET_SIZE) })
        .strict(),
      handed_in_at: iso.nullable(),
    })
    .partial()
    .strict(),
  // Summaries are written by the server; a device saves, stops, continues or deletes them.
  summaries: z
    .object({ saved: z.boolean(), stop_at: iso.nullable(), retry_at: iso.nullable(), deleted_at: iso.nullable() })
    .partial()
    .strict(),
  attempts: z
    .object({
      created_at: iso,
      exercise_id: z.uuid(),
      course_id: z.uuid(),
      exam_run_id: z.uuid().nullable(),
      answer: attemptAnswer,
      has_photo: z.boolean(),
      self_score: z.number().min(0).max(1000).nullable(),
      override_score: z.number().min(0).max(1000).nullable(),
      grading_status: z.enum(['graded_on_device', 'self_graded', 'waiting_for_ai']),
      max_points: z.number().min(0).max(1000),
    })
    .partial()
    .strict(),
} satisfies Record<SyncedTable, z.ZodType>;

export const outboxEntrySchema = z.object({
  change_id: z.uuid(),
  table: z.enum(['courses', 'topics', 'activity', 'materials', 'pages', 'ai_budgets', 'messages', 'exercise_sets', 'exercises', 'attempts', 'exams', 'exam_runs', 'summaries']),
  record_id: z.uuid(),
  op: z.enum(['create', 'update']),
  fields: z.record(z.string(), z.unknown()),
  changed_at: iso,
});

export const pushRequestSchema = z.object({
  entries: z.array(outboxEntrySchema).max(PUSH_LIMIT),
});
export type PushRequest = z.infer<typeof pushRequestSchema>;

export const loginRequestSchema = z.object({
  login: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(1000),
  device: z.object({ id: z.uuid(), kind: z.enum(DEVICE_KINDS) }),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** G1: creating the single account from the login screen, while none exists. */
export const setupRequestSchema = z.object({
  login: z.string().trim().min(1).max(200),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(1000),
  device: z.object({ id: z.uuid(), kind: z.enum(DEVICE_KINDS) }),
});

export const deleteAccountRequestSchema = z.object({ login: z.string().min(1).max(200) });
