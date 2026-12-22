import { randomUUID } from 'node:crypto';
import type { MessageSource, SummarySection, SummaryStatus } from '@kazuguru/shared';
import { BudgetExceededError } from '../ai/ai.ts';
import { AiAccountError, AiBusyError, AiNotSetUpError } from '../ai/provider.ts';
import type { QuotablePage } from '../ask/check.ts';
import { lockChanges, transaction, type Db } from '../db/db.ts';
import { queueJob, type JobOutcome, type JobRow, type WorkContext } from '../materials/process.ts';
import { serverStamps, serverUpdate } from '../sync/server-write.ts';
import { checkBatch, mergeSummary } from './merge.ts';
import {
  SUMMARY_BATCH_CHARS,
  SUMMARY_PAGE_CHARS,
  summaryRequest,
  summarySchema,
  type PageForSummary,
  type SummaryPlan,
} from './prompts.ts';

/**
 * Writing a summary (S1–S6; SPEC, AI design › Summaries). The first call of a question decides that
 * it wants a summary; then this job reads every page of the ticked files, one batch per run, so
 * answers and other work are not held up. The server keeps working when the app is closed.
 */

interface SummaryRow {
  id: string;
  user_id: string;
  course_id: string;
  reply_to: string;
  status: SummaryStatus;
  pages_total: number;
  pages_read: number;
  missing_pages: string[];
  sections: SummarySection[];
  sources: MessageSource[];
  stop_at: string | null;
  deleted_at: string | null;
  plan: SummaryPlan;
  page_ids: string[];
  next_index: number;
}

const SUMMARY_FIELDS = [
  'created_at', 'course_id', 'conversation_id', 'reply_to', 'title', 'material_ids', 'status', 'pages_total', 'pages_read',
  'reading_from', 'reading_to', 'missing_pages', 'sections', 'sources', 'saved', 'error',
];

/** The question of a summary, as the first call of Ask saw it. */
export interface SummaryQuestion {
  id: string;
  user_id: string;
  course_id: string;
  conversation_id: string;
  text: string;
  created_at: string;
}

/**
 * Step 1: the summary is created, empty, with every page of the ticked files in the order of the
 * files and their pages; its job starts. The question gets no answer in messages.
 */
export async function startSummary(
  ctx: WorkContext,
  question: SummaryQuestion,
  materialIds: string[],
  intent: { title: string; entry: string; has_terms: boolean },
): Promise<void> {
  const pages = await ctx.db.query<{ id: string }>(
    `select p.id from pages p join materials m on m.id = p.material_id
      where p.material_id = any($1::uuid[]) and p.user_id = $2 and p.deleted_at is null and m.deleted_at is null
      order by m.created_at, m.id, p.page_number`,
    [materialIds, question.user_id],
  );
  const plan: SummaryPlan = { entry: intent.entry.trim().slice(0, 300) || 'the main points', has_terms: intent.has_terms };
  const title = intent.title.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Summary';
  const id = randomUUID();
  const created = await transaction(ctx.db, async (tx) => {
    await lockChanges(tx);
    // After its question, even if the device's clock runs ahead.
    const now = new Date(Math.max(Date.now(), Date.parse(question.created_at) + 1)).toISOString();
    const r = await tx.query(
      `insert into summaries (id, user_id, course_id, conversation_id, reply_to, title, material_ids, status, pages_total,
                              plan, page_ids, created_at, updated_at, field_times)
       values ($1, $2, $3, $4, $5, $6, $7, 'writing', $8, $9, $10, $11, $11, $12)
       on conflict (reply_to) do nothing`,
      [
        id,
        question.user_id,
        question.course_id,
        question.conversation_id,
        question.id,
        title,
        materialIds,
        pages.rows.length,
        JSON.stringify(plan),
        pages.rows.map((p) => p.id),
        now,
        serverStamps(SUMMARY_FIELDS, now),
      ],
    );
    if (r.rowCount) await queueJob(tx, { userId: question.user_id, kind: 'summary', summaryId: id });
    return (r.rowCount ?? 0) > 0;
  });
  if (created) ctx.notify(question.user_id);
}

export async function hasSummary(db: Db, questionId: string): Promise<boolean> {
  const r = await db.query('select 1 from summaries where reply_to = $1', [questionId]);
  return (r.rowCount ?? 0) > 0;
}

async function loadSummary(ctx: WorkContext, id: string): Promise<SummaryRow | null> {
  const r = await ctx.db.query<SummaryRow>(
    `select id, user_id, course_id, reply_to, status, pages_total, pages_read, missing_pages, sections, sources, stop_at,
            deleted_at, plan, page_ids, next_index
       from summaries where id = $1`,
    [id],
  );
  const row = r.rows[0];
  return row && !row.deleted_at ? row : null;
}

/** Steps 2–6, one batch per run. */
export async function writeSummary(ctx: WorkContext, job: JobRow): Promise<JobOutcome> {
  const summary = await loadSummary(ctx, job.summary_id!);
  if (!summary || summary.status !== 'writing') return 'done';
  const update = async (fields: Record<string, unknown>) => {
    await serverUpdate(ctx.db, 'summaries', { id: summary.id }, fields);
    ctx.notify(summary.user_id);
  };
  if (summary.stop_at) {
    await update({ status: 'stopped', reading_from: null, reading_to: null });
    return 'done';
  }
  if (summary.next_index >= summary.page_ids.length) return finish(ctx, summary, update);

  // Step 2: the next pages, about 24,000 characters.
  const batch = await nextBatch(ctx, summary);
  const ids = summary.page_ids.slice(summary.next_index, summary.next_index + batch.count);
  await update({ reading_from: summary.pages_read + 1, reading_to: summary.pages_read + batch.count, error: null });

  let entries: ReturnType<typeof checkBatch>['entries'] = [];
  let missing: string[] = [];
  if (batch.pages.length > 0) {
    const question = await ctx.db.query<{ text: string }>('select text from messages where id = $1', [summary.reply_to]);
    const byRef = new Map<string, QuotablePage>(batch.pages.map((p) => [p.ref, { id: p.id, text: p.fullText }]));
    try {
      const result = await ctx.ai.structured(
        summary.user_id,
        'summaries',
        summaryRequest(question.rows[0]?.text ?? '', summary.plan, batch.pages),
        summarySchema([...byRef.keys()]),
      );
      entries = checkBatch(result, byRef, summary.plan.has_terms).entries;
    } catch (error) {
      // A rate limit, the monthly limit or a missing key: the worker waits or says why (step 7).
      if (error instanceof AiBusyError || error instanceof BudgetExceededError || error instanceof AiNotSetUpError || error instanceof AiAccountError) {
        throw error;
      }
      // Step 6: a failed batch is tried once more; then its pages are listed as missing.
      if ((summary.plan.failures ?? 0) < 1) {
        await ctx.db.query(`update summaries set plan = plan || '{"failures": 1}'::jsonb where id = $1`, [summary.id]);
        return 'queued';
      }
      missing = ids;
    }
  }

  // Step 5: merged in plain code, in the order of the files and pages.
  const merged = mergeSummary({ sections: summary.sections, sources: summary.sources }, entries, await pageOrder(ctx, summary));
  await transaction(ctx.db, async (tx) => {
    await tx.query(
      `update summaries set next_index = $2, plan = plan - 'failures' where id = $1`,
      [summary.id, summary.next_index + batch.count],
    );
    await serverUpdate(tx, 'summaries', { id: summary.id }, {
      sections: JSON.stringify(merged.sections),
      sources: JSON.stringify(merged.sources),
      pages_read: summary.pages_read + batch.count,
      missing_pages: [...summary.missing_pages, ...missing],
    });
  });
  ctx.notify(summary.user_id);

  // S2: Stop keeps the finished part, also when it came while this batch was read.
  const now = await loadSummary(ctx, summary.id);
  if (!now) return 'done';
  if (now.stop_at) {
    await update({ status: 'stopped', reading_from: null, reading_to: null });
    return 'done';
  }
  if (now.next_index >= now.page_ids.length) return finish(ctx, now, update);
  return 'queued';
}

/** All pages read: ready, or failed if nothing could be read at all. */
async function finish(ctx: WorkContext, summary: SummaryRow, update: (f: Record<string, unknown>) => Promise<void>): Promise<JobOutcome> {
  const current = (await loadSummary(ctx, summary.id)) ?? summary;
  const empty = current.sections.length === 0;
  const failed = empty && current.missing_pages.length > 0;
  await update({
    status: failed ? 'failed' : 'ready',
    reading_from: null,
    reading_to: null,
    error: failed ? 'The AI could not read these pages. Try again later.' : null,
  });
  return 'done';
}

/** The pages of the next batch: whole pages, cut at a page limit, until about 24,000 characters. */
async function nextBatch(ctx: WorkContext, summary: SummaryRow) {
  const rest = summary.page_ids.slice(summary.next_index, summary.next_index + 200);
  const r = await ctx.db.query<{ id: string; page_number: number; text: string; file: string }>(
    `select p.id, p.page_number, p.text, m.name as file from pages p join materials m on m.id = p.material_id
      where p.id = any($1::uuid[]) and p.user_id = $2`,
    [rest, summary.user_id],
  );
  const byId = new Map(r.rows.map((p) => [p.id, p]));
  const pages: (PageForSummary & { id: string; fullText: string })[] = [];
  let chars = 0;
  let count = 0;
  for (const id of rest) {
    const page = byId.get(id);
    const text = (page?.text ?? '').slice(0, SUMMARY_PAGE_CHARS);
    if (count > 0 && chars + text.length > SUMMARY_BATCH_CHARS) break;
    count++;
    chars += text.length;
    // A deleted page, or one without text, is passed over.
    if (page && text.trim()) pages.push({ ref: `P${pages.length + 1}`, id, file: page.file, page_number: page.page_number, text, fullText: page.text });
  }
  return { pages, count };
}

/** A page's place in the ticked files, in the course's order of files (step 5). */
async function pageOrder(ctx: WorkContext, summary: SummaryRow): Promise<Map<string, number>> {
  const r = await ctx.db.query<{ id: string }>(
    `select p.id from pages p join materials m on m.id = p.material_id
      where p.course_id = $1 and p.user_id = $2
      order by m.created_at, m.id, p.page_number`,
    [summary.course_id, summary.user_id],
  );
  return new Map(r.rows.map((p, i) => [p.id, i]));
}

/** The job ended without finishing: the card says why. `writing`: it waits for the monthly limit. */
export async function summaryFailed(ctx: WorkContext, job: JobRow, status: 'writing' | 'failed', reason: string): Promise<void> {
  const summary = await loadSummary(ctx, job.summary_id!);
  if (!summary || summary.status !== 'writing') return;
  await serverUpdate(ctx.db, 'summaries', { id: summary.id }, {
    status,
    error: reason,
    ...(status === 'failed' ? { reading_from: null, reading_to: null } : {}),
  });
  ctx.notify(summary.user_id);
}

/** S2, S6: a device stopped a summary, asked to continue it, or deleted it. */
export async function summaryChanged(ctx: WorkContext, userId: string, id: string, values: Record<string, unknown>): Promise<boolean> {
  if (values.stop_at || values.deleted_at) {
    // A job that is running notices after its batch; one that waits is stopped now.
    const waiting = await ctx.db.query(
      `update jobs set status = 'cancelled', updated_at = now()
        where summary_id = $1 and status in ('queued', 'waiting_for_budget', 'failed') returning id`,
      [id],
    );
    if (waiting.rowCount && !values.deleted_at) {
      await serverUpdate(ctx.db, 'summaries', { id }, { status: 'stopped', reading_from: null, reading_to: null });
      ctx.notify(userId);
    }
    return false;
  }
  if (values.retry_at) {
    const summary = await loadSummary(ctx, id);
    if (!summary || (summary.status === 'writing' && !summary.stop_at)) return false;
    // The missing pages first, then the pages not read yet.
    const queue = [...summary.missing_pages, ...summary.page_ids.slice(summary.next_index)];
    if (queue.length === 0) return false;
    await transaction(ctx.db, async (tx) => {
      await tx.query(`update summaries set page_ids = $2, next_index = 0, plan = plan - 'failures' where id = $1`, [id, queue]);
      await serverUpdate(tx, 'summaries', { id }, {
        status: 'writing',
        error: null,
        stop_at: null,
        missing_pages: [],
        pages_read: summary.pages_total - queue.length,
      });
    });
    const again = await ctx.db.query(
      `update jobs set status = 'queued', attempts = 0, run_after = now(), updated_at = now()
        where summary_id = $1 and status in ('failed', 'done', 'cancelled', 'waiting_for_budget') returning id`,
      [id],
    );
    if (!again.rowCount) await queueJob(ctx.db, { userId, kind: 'summary', summaryId: id });
    ctx.notify(userId);
    return true;
  }
  return false;
}
