import { readFile } from 'node:fs/promises';
import type { AttemptAnswer, AttemptFeedback, RubricItem, TextSolution } from '@kazuguru/shared';
import type { JobOutcome, JobRow, WorkContext } from '../materials/process.ts';
import { photoPath } from '../materials/storage.ts';
import { serverUpdate } from '../sync/server-write.ts';
import { gradeRequest, gradeSchema, type PageForExercise } from './prompts.ts';
import { gradeFeedback } from './validate.ts';

/** E5, E6: grading an open text, code or photo answer with the AI, as a server job. */

interface AttemptRow {
  id: string;
  user_id: string;
  exercise_id: string;
  answer: AttemptAnswer;
  has_photo: boolean;
  photo_mime: string | null;
  grading_status: string;
  ai_score: number | null;
  deleted_at: string | null;
}

interface ExerciseRow {
  prompt: string;
  type: string;
  rubric: RubricItem[];
  solution: TextSolution;
  source_page_ids: string[];
  course_id: string;
}

const PAGE_CHARS = 4_000;

async function loadAttempt(ctx: WorkContext, id: string): Promise<AttemptRow | null> {
  const r = await ctx.db.query<AttemptRow>(
    `select id, user_id, exercise_id, answer, has_photo, photo_mime, grading_status, ai_score, deleted_at from attempts where id = $1`,
    [id],
  );
  const row = r.rows[0];
  return row && !row.deleted_at ? row : null;
}

export async function gradeAttempt(ctx: WorkContext, job: JobRow): Promise<JobOutcome> {
  const attempt = await loadAttempt(ctx, job.attempt_id!);
  if (!attempt || attempt.ai_score !== null || attempt.grading_status === 'graded_by_ai') return 'done';
  // A photo answer is graded once the photo has arrived; its upload queues the job again.
  if (attempt.has_photo && !attempt.photo_mime) return 'done';
  const exercise = (
    await ctx.db.query<ExerciseRow>(
      `select prompt, type, rubric, solution, source_page_ids, course_id from exercises where id = $1 and user_id = $2`,
      [attempt.exercise_id, attempt.user_id],
    )
  ).rows[0];
  if (!exercise || (exercise.type !== 'open_text' && exercise.type !== 'code')) return 'done';
  const course = await ctx.db.query<{ language: string }>('select language from courses where id = $1', [exercise.course_id]);
  const pages = await ctx.db.query<PageForExercise>(
    `select 'P' || row_number() over (order by m.name, p.page_number) as ref, m.name as file, p.page_number, left(p.text, $3) as text
       from pages p join materials m on m.id = p.material_id
      where p.id = any($1::uuid[]) and p.user_id = $2`,
    [exercise.source_page_ids, attempt.user_id, PAGE_CHARS],
  );

  const answerText = 'text' in attempt.answer ? attempt.answer.text : 'code' in attempt.answer ? attempt.answer.code : '';
  let photo: { mime: 'image/png' | 'image/jpeg' | 'image/webp'; data: Buffer } | null = null;
  if (attempt.has_photo && attempt.photo_mime) {
    const mime = attempt.photo_mime as 'image/png' | 'image/jpeg' | 'image/webp';
    photo = { mime, data: await readFile(photoPath(ctx.config.filesDir, attempt.user_id, attempt.id, mime)) };
  }
  const grade = await ctx.ai.structured(
    attempt.user_id,
    'grading',
    gradeRequest({
      prompt: exercise.prompt,
      rubric: exercise.rubric,
      modelAnswer: exercise.solution.answer,
      pages: pages.rows,
      answer: photo ? null : answerText,
      photo,
      courseLanguage: course.rows[0]?.language ?? 'material',
    }),
    gradeSchema(),
  );
  const { score, feedback } = gradeFeedback(grade, exercise.rubric, photo ? '' : answerText);
  await serverUpdate(ctx.db, 'attempts', { id: attempt.id }, { ai_score: score, feedback, grading_status: 'graded_by_ai' });
  ctx.notify(attempt.user_id);
  return 'done';
}

/** Grading did not work: the attempt keeps waiting, with the reason, and can be graded by hand. */
export async function gradeFailed(ctx: WorkContext, job: JobRow, reason: string): Promise<void> {
  const attempt = await loadAttempt(ctx, job.attempt_id!);
  if (!attempt || attempt.grading_status === 'graded_by_ai') return;
  const feedback: AttemptFeedback = { summary: '', criteria: [], unreadable: false, unsure: false, error: reason };
  await serverUpdate(ctx.db, 'attempts', { id: attempt.id }, { feedback });
  ctx.notify(attempt.user_id);
}
