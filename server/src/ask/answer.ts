import { randomUUID } from 'node:crypto';
import type { MessageOutcome, MessageSource } from '@kazuguru/shared';
import { lockChanges, transaction } from '../db/db.ts';
import type { JobOutcome, JobRow, WorkContext } from '../materials/process.ts';
import { serverStamps } from '../sync/server-write.ts';
import { checkAnswer, type QuotablePage } from './check.ts';
import { answerRequest, answerSchema, ANSWER_CHARS, searchRequest, searchSchema, type PageForAnswer, type SearchFromAi, type Turn } from './prompts.ts';
import { hasSummary, startSummary } from '../summaries/write.ts';
import { allPages, findPages, scopeSize, type FoundPage, type SearchScope } from './search.ts';

/**
 * Answering a question (A1–A6), as a server job: the device writes the question into its local
 * database, it syncs here, and the answer syncs back (rule 1).
 */

interface QuestionRow {
  id: string;
  user_id: string;
  course_id: string;
  conversation_id: string;
  role: string;
  text: string;
  material_ids: string[];
  page_id: string | null;
  created_at: string;
  deleted_at: string | null;
}

/** Earlier turns of a conversation given to the AI for follow-up questions. */
const HISTORY_TURNS = 6;
const HISTORY_CHARS = 1_500;

const ANSWER_FIELDS = [
  'created_at', 'course_id', 'conversation_id', 'role', 'text', 'material_ids', 'page_id', 'reply_to', 'outcome', 'sources', 'saved',
];

export async function answerQuestion(ctx: WorkContext, job: JobRow): Promise<JobOutcome> {
  const question = await loadQuestion(ctx, job.message_id!);
  if (!question || (await hasAnswer(ctx, question.id))) return 'done';

  // A1, rule 3: only the ticked files of this course and account are read.
  const materials = await ctx.db.query<{ id: string }>(
    `select id from materials where id = any($1::uuid[]) and user_id = $2 and course_id = $3 and deleted_at is null`,
    [question.material_ids, question.user_id, question.course_id],
  );
  const scope: SearchScope = { userId: question.user_id, courseId: question.course_id, materialIds: materials.rows.map((m) => m.id) };
  const history = await loadHistory(ctx, question);
  const pageId = await focusPage(ctx, question, scope);

  let pages: FoundPage[] = [];
  if (scope.materialIds.length > 0) {
    // The cheap first call: search terms, and whether the student wants an answer or a summary (S1).
    const topics = await ctx.db.query<{ id: string; name: string }>(
      `select id, name from topics where course_id = $1 and user_id = $2 and deleted_at is null order by position`,
      [question.course_id, question.user_id],
    );
    const sample = (await allPages(ctx.db, scope))
      .slice(0, 3)
      .map((p) => p.text.slice(0, 400))
      .join('\n…\n');
    const topicIds = topics.rows.map((t) => t.id);
    const search = (await ctx.ai.structured(
      question.user_id,
      'answering',
      searchRequest(question.text, history, topics.rows, sample),
      searchSchema(topicIds),
    )) as SearchFromAi;
    if (search.kind === 'summary' && (await scopeSize(ctx.db, scope)) > 0) {
      // S1, S2: a summary reads every page of the ticked files, in its own job.
      await startSummary(ctx, question, scope.materialIds, search);
      return 'done';
    }
    if ((await scopeSize(ctx.db, scope)) <= ANSWER_CHARS) {
      // Small enough to give whole: no search needed.
      pages = await allPages(ctx.db, scope);
    } else {
      pages = await findPages(ctx.db, scope, {
        terms: search.search_terms,
        topicIds: (search.topic_ids ?? []).filter((id) => topicIds.includes(id)),
        pageId,
      });
    }
  }

  if (pages.length === 0) {
    await writeAnswer(ctx, question, { outcome: 'not_answered', text: '', sources: [] });
    return 'done';
  }

  const given: PageForAnswer[] = pages.map((p, i) => ({ ref: `P${i + 1}`, file: p.file, page_number: p.page_number, text: p.text }));
  const byRef = new Map<string, QuotablePage>(pages.map((p, i) => [`P${i + 1}`, { id: p.id, text: p.text }]));
  const answer = await ctx.ai.structured(
    question.user_id,
    'answering',
    answerRequest(question.text, history, given),
    answerSchema([...byRef.keys()]),
  );
  await writeAnswer(ctx, question, checkAnswer(answer, byRef));
  return 'done';
}

/** The answer of a question that could not be answered, with the reason for the user. */
export async function answerFailed(ctx: WorkContext, job: JobRow, reason: string): Promise<void> {
  const question = await loadQuestion(ctx, job.message_id!);
  if (!question || (await hasAnswer(ctx, question.id))) return;
  await writeAnswer(ctx, question, { outcome: 'failed', text: reason, sources: [] });
}

async function loadQuestion(ctx: WorkContext, id: string): Promise<QuestionRow | null> {
  const r = await ctx.db.query<QuestionRow>(
    `select id, user_id, course_id, conversation_id, role, text, material_ids, page_id, created_at, deleted_at
       from messages where id = $1`,
    [id],
  );
  const row = r.rows[0];
  return row && row.role === 'user' && !row.deleted_at ? row : null;
}

/** A question gets one answer, or a summary instead (S1). */
async function hasAnswer(ctx: WorkContext, questionId: string): Promise<boolean> {
  const r = await ctx.db.query(`select 1 from messages where reply_to = $1 and role = 'assistant'`, [questionId]);
  return (r.rowCount ?? 0) > 0 || (await hasSummary(ctx.db, questionId));
}

/** A6: the questions and answers before this one in the same conversation. */
async function loadHistory(ctx: WorkContext, question: QuestionRow): Promise<Turn[]> {
  const r = await ctx.db.query<{ role: 'user' | 'assistant'; text: string; outcome: MessageOutcome | null }>(
    `select role, text, outcome from (
       select role, text, outcome, created_at from messages
        where conversation_id = $1 and user_id = $2 and created_at < $3 and deleted_at is null
        order by created_at desc limit $4) earlier
     order by created_at`,
    [question.conversation_id, question.user_id, question.created_at, HISTORY_TURNS],
  );
  return r.rows.flatMap((m): Turn[] => {
    if (m.role === 'user') return [{ role: 'user', text: m.text.slice(0, HISTORY_CHARS) }];
    if (m.outcome === 'answered') return [{ role: 'assistant', text: m.text.replace(/\s*\[\d+\]/g, '').slice(0, HISTORY_CHARS) }];
    if (m.outcome === 'not_answered') return [{ role: 'assistant', text: 'The files do not answer this.' }];
    return [];
  });
}

/** "Ask about this page": the page, if it belongs to one of the ticked files. */
async function focusPage(ctx: WorkContext, question: QuestionRow, scope: SearchScope): Promise<string | null> {
  if (!question.page_id) return null;
  const r = await ctx.db.query(
    `select 1 from pages where id = $1 and user_id = $2 and material_id = any($3::uuid[]) and deleted_at is null`,
    [question.page_id, scope.userId, scope.materialIds],
  );
  return r.rowCount ? question.page_id : null;
}

async function writeAnswer(
  ctx: WorkContext,
  question: QuestionRow,
  answer: { outcome: MessageOutcome; text: string; sources: MessageSource[] },
): Promise<void> {
  await transaction(ctx.db, async (tx) => {
    await lockChanges(tx);
    // After its question, even if the device's clock runs ahead.
    const now = new Date(Math.max(Date.now(), Date.parse(question.created_at) + 1)).toISOString();
    await tx.query(
      `insert into messages (id, user_id, course_id, conversation_id, role, text, material_ids, page_id, reply_to, outcome,
                             sources, saved, created_at, updated_at, field_times)
       values ($1, $2, $3, $4, 'assistant', $5, $6, null, $7, $8, $9, false, $10, $10, $11)
       on conflict (reply_to) where role = 'assistant' do nothing`,
      [
        randomUUID(),
        question.user_id,
        question.course_id,
        question.conversation_id,
        answer.text,
        question.material_ids,
        question.id,
        answer.outcome,
        JSON.stringify(answer.sources),
        now,
        serverStamps(ANSWER_FIELDS, now),
      ],
    );
  });
  ctx.notify(question.user_id);
}
