import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { LARGE_JOB_EUR, type MaterialStatus, type MaterialStep } from '@kazuguru/shared';
import { Ai } from '../ai/ai.ts';
import type { Config } from '../config.ts';
import { lockChanges, transaction, type Db, type Tx } from '../db/db.ts';
import { serverStamps, serverUpdate } from '../sync/server-write.ts';
import { ExtractError, LITTLE_TEXT, pdfPageCount, pdfPageText, renderPdfPage, textFilePages } from './extract.ts';
import {
  MATCH_BATCH_CHARS,
  MATCH_BATCH_PAGES,
  matchedTopics,
  matchRequest,
  matchSchema,
  readPageRequest,
  type TopicForMatching,
} from './prompts.ts';
import { materialFolder, originalPath } from './storage.ts';
import { answerQuestion } from '../ask/answer.ts';
import { createSet } from '../exercises/create.ts';
import { gradeAttempt } from '../exercises/grade.ts';
import { writeSummary } from '../summaries/write.ts';

export interface WorkContext {
  config: Config;
  db: Db;
  ai: Ai;
  /** Something changed for this account; open apps fetch it. */
  notify: (userId: string) => void;
}

export interface JobRow {
  id: string;
  user_id: string;
  kind: 'process_material' | 'match_topic' | 'answer' | 'create_set' | 'grade' | 'summary';
  material_id: string | null;
  topic_id: string | null;
  message_id: string | null;
  set_id: string | null;
  attempt_id: string | null;
  summary_id: string | null;
  attempts: number;
  /** Parts done so far: the batches of a set. */
  progress: number;
}

/** How a job run ended, if not with an error. */
/** queued: a part is done, and the job continues after other waiting work (see Worker). */
export type JobOutcome = 'done' | 'waiting_for_approval' | 'queued';

interface MaterialRow {
  id: string;
  user_id: string;
  course_id: string;
  name: string;
  mime: string;
  topic_ids: string[];
  page_count: number;
  approved_at: string | null;
  deleted_at: string | null;
}

interface PageRow {
  id: string;
  page_number: number;
  text: string;
  has_image: boolean;
  read_by_ai: boolean;
  labelled: boolean;
  topic_ids: string[];
}

const PAGE_FIELDS = ['material_id', 'course_id', 'page_number', 'text', 'has_image', 'read_by_ai', 'topic_ids', 'created_at'];

/** Progress is written at most this often, so devices are not flooded with changes. */
const PROGRESS_EVERY_MS = 700;

export async function runJob(ctx: WorkContext, job: JobRow): Promise<JobOutcome> {
  if (job.kind === 'process_material') return processMaterial(ctx, job);
  if (job.kind === 'answer') return answerQuestion(ctx, job);
  if (job.kind === 'create_set') return createSet(ctx, job);
  if (job.kind === 'grade') return gradeAttempt(ctx, job);
  if (job.kind === 'summary') return writeSummary(ctx, job);
  return matchNewTopic(ctx, job);
}

async function loadMaterial(ctx: WorkContext, id: string): Promise<MaterialRow | null> {
  const r = await ctx.db.query<MaterialRow>(
    'select id, user_id, course_id, name, mime, topic_ids, page_count, approved_at, deleted_at from materials where id = $1',
    [id],
  );
  const row = r.rows[0];
  return row && !row.deleted_at ? row : null;
}

async function loadPages(ctx: WorkContext, materialId: string): Promise<PageRow[]> {
  const r = await ctx.db.query<PageRow>(
    `select id, page_number, text, has_image, read_by_ai, labelled, topic_ids from pages
      where material_id = $1 and deleted_at is null order by page_number`,
    [materialId],
  );
  return r.rows;
}

/** The topics a file's pages are matched against: its own, or all of the course's. */
async function topicsFor(ctx: WorkContext, material: MaterialRow): Promise<TopicForMatching[]> {
  const r = await ctx.db.query<TopicForMatching>(
    `select id, name from topics where course_id = $1 and user_id = $2 and deleted_at is null
       and (cardinality($3::uuid[]) = 0 or id = any($3::uuid[])) order by position`,
    [material.course_id, material.user_id, material.topic_ids],
  );
  return r.rows;
}

/** Writes the visible state of a file and tells open apps. */
class Progress {
  private last = 0;
  private readonly ctx: WorkContext;
  private readonly material: MaterialRow;

  constructor(ctx: WorkContext, material: MaterialRow) {
    this.ctx = ctx;
    this.material = material;
  }

  async set(fields: Partial<{ status: MaterialStatus; step: MaterialStep; progress_done: number; progress_total: number; page_count: number; error: string | null; estimate_eur: number | null }>) {
    await serverUpdate(this.ctx.db, 'materials', { id: this.material.id }, fields);
    this.last = Date.now();
    this.ctx.notify(this.material.user_id);
  }

  /** Progress inside a step: written now and then, and always at the end. */
  async step(done: number, total: number) {
    if (done < total && Date.now() - this.last < PROGRESS_EVERY_MS) return;
    await this.set({ progress_done: done, progress_total: total });
  }
}

function imageMime(mime: string): 'image/png' | 'image/jpeg' | 'image/webp' {
  return mime === 'image/jpeg' || mime === 'image/webp' ? mime : 'image/png';
}

/** Groups pages into matching requests of a manageable size. */
function batches<T extends { text: string }>(pages: T[]): T[][] {
  const result: T[][] = [];
  let current: T[] = [];
  let chars = 0;
  for (const page of pages) {
    if (current.length > 0 && (current.length >= MATCH_BATCH_PAGES || chars + page.text.length > MATCH_BATCH_CHARS)) {
      result.push(current);
      current = [];
      chars = 0;
    }
    current.push(page);
    chars += page.text.length;
  }
  if (current.length) result.push(current);
  return result;
}

/** C2, C3: from an uploaded file to pages matched to the user's topics. */
async function processMaterial(ctx: WorkContext, job: JobRow): Promise<JobOutcome> {
  const material = await loadMaterial(ctx, job.material_id!);
  if (!material) return 'done';
  const progress = new Progress(ctx, material);
  const file = originalPath(ctx.config.filesDir, material.user_id, material.id, material.mime);
  const folder = materialFolder(ctx.config.filesDir, material.user_id, material.id);
  const isPdf = material.mime === 'application/pdf';
  const isImage = material.mime.startsWith('image/');
  try {
    await stat(file);
  } catch {
    throw new ExtractError('The file is missing on the server.');
  }

  // 1. Pages and their text. Pages already stored are kept, so a restart continues here.
  let pages = await loadPages(ctx, material.id);
  if (material.page_count === 0 || pages.length < material.page_count) {
    await progress.set({ status: 'processing', step: 'pages', error: null });
    const texts = isPdf || isImage ? null : await textFilePages(file);
    const total = isPdf ? await pdfPageCount(file) : isImage ? 1 : texts!.length;
    await progress.set({ page_count: total, progress_done: pages.length, progress_total: total });
    const have = new Set(pages.map((p) => p.page_number));
    for (let n = 1; n <= total; n++) {
      if (have.has(n)) continue;
      const text = isPdf ? await pdfPageText(file, n) : isImage ? '' : texts![n - 1]!;
      await transaction(ctx.db, async (tx) => {
        await lockChanges(tx);
        await tx.query(
          `insert into pages (id, user_id, material_id, course_id, page_number, text, has_image, field_times)
           values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (material_id, page_number) do nothing`,
          [randomUUID(), material.user_id, material.id, material.course_id, n, text, isPdf || isImage, serverStamps(PAGE_FIELDS)],
        );
      });
      await progress.step(n, total);
    }
    pages = await loadPages(ctx, material.id);
  }

  // 2. What is left to do, and what it costs at most.
  const toRead = pages.filter((p) => p.has_image && !p.read_by_ai && p.text.trim().length < LITTLE_TEXT);
  const toMatch = pages.filter((p) => !p.labelled);
  const topics = await topicsFor(ctx, material);
  if (toRead.length + toMatch.length > 0 && ctx.ai.available && !material.approved_at) {
    const estimate = estimateCost(ctx, toRead.length, topics.length ? toMatch : [], topics);
    // SPEC, Cost: before a large job, the app shows an estimated cost.
    if (estimate > LARGE_JOB_EUR || !(await ctx.ai.fits(material.user_id, estimate))) {
      await progress.set({ status: 'waiting_for_approval', estimate_eur: Math.ceil(estimate * 100) / 100 });
      return 'waiting_for_approval';
    }
  }

  // 3. Pages with little text are read from their image by the AI.
  if (toRead.length) {
    await progress.set({ status: 'processing', step: 'reading', progress_done: 0, progress_total: toRead.length, error: null });
    for (const [i, page] of toRead.entries()) {
      const image = isPdf ? await renderPdfPage(file, page.page_number, folder) : file;
      const text = await ctx.ai.text(material.user_id, 'reading', readPageRequest(await readFile(image), imageMime(material.mime)));
      await serverUpdate(ctx.db, 'pages', { id: page.id }, { text: text.trim(), read_by_ai: true });
      page.text = text.trim();
      await progress.step(i + 1, toRead.length);
    }
  }

  // 4. Matching pages to the user's topics. Without topics there is nothing to match yet.
  if (toMatch.length) {
    if (topics.length === 0) {
      await ctx.db.query('update pages set labelled = true where material_id = $1', [material.id]);
    } else {
      await progress.set({ status: 'processing', step: 'matching', progress_done: 0, progress_total: toMatch.length, error: null });
      let done = 0;
      for (const batch of batches(toMatch)) {
        await matchBatch(ctx, material.user_id, batch, topics, false);
        done += batch.length;
        await progress.step(done, toMatch.length);
      }
    }
  }

  await progress.set({
    status: 'ready',
    step: 'done',
    progress_done: pages.length,
    progress_total: pages.length,
    error: null,
    estimate_eur: null,
  });
  return 'done';
}

/** Matches one batch of pages and stores the result. `add` keeps topics a page already has. */
async function matchBatch(ctx: WorkContext, userId: string, batch: PageRow[], topics: TopicForMatching[], add: boolean) {
  const ids = topics.map((t) => t.id);
  const numbers = batch.map((p) => p.page_number);
  const answer = await ctx.ai.structured(userId, 'reading', matchRequest(batch, topics), matchSchema(ids));
  const result = matchedTopics(answer, numbers, ids);
  for (const page of batch) {
    const matched = result.get(page.page_number) ?? [];
    const next = add ? [...new Set([...page.topic_ids, ...matched])] : matched;
    await transaction(ctx.db, async (tx) => {
      if (!add) await tx.query('delete from page_topics where page_id = $1', [page.id]);
      for (const topicId of matched) {
        await tx.query('insert into page_topics (page_id, topic_id) values ($1, $2) on conflict do nothing', [page.id, topicId]);
      }
      await tx.query('update pages set labelled = true where id = $1', [page.id]);
      await serverUpdate(tx, 'pages', { id: page.id }, { topic_ids: next });
    });
    page.topic_ids = next;
  }
}

/** The most reading and matching can cost, for the approval of large jobs. */
function estimateCost(ctx: WorkContext, pagesToRead: number, toMatch: PageRow[], topics: TopicForMatching[]): number {
  const readOne = ctx.ai.maxCost(readPageRequest(Buffer.alloc(0), 'image/png'));
  let total = pagesToRead * readOne;
  for (const batch of batches(toMatch)) {
    // Pages still to be read count with a typical length.
    const sized = batch.map((p) => ({ ...p, text: p.text.length < LITTLE_TEXT ? 'x'.repeat(2000) : p.text }));
    total += ctx.ai.maxCost(matchRequest(sized, topics));
  }
  return total;
}

/** A topic added after the material: whole-course files are matched against the new topic only. */
async function matchNewTopic(ctx: WorkContext, job: JobRow): Promise<JobOutcome> {
  const topic = await ctx.db.query<TopicForMatching & { course_id: string; deleted_at: string | null }>(
    'select id, name, course_id, deleted_at from topics where id = $1',
    [job.topic_id],
  );
  const row = topic.rows[0];
  if (!row || row.deleted_at) return 'done';
  const materials = await ctx.db.query<{ id: string }>(
    `select id from materials where course_id = $1 and user_id = $2 and deleted_at is null
       and cardinality(topic_ids) = 0 and status = 'ready'`,
    [row.course_id, job.user_id],
  );
  for (const material of materials.rows) {
    const pages = await loadPages(ctx, material.id);
    for (const batch of batches(pages)) await matchBatch(ctx, job.user_id, batch, [row], true);
    ctx.notify(job.user_id);
  }
  return 'done';
}

/** A job of this kind for this file or topic, queued to run now. */
export async function queueJob(
  db: Db | Tx,
  job: {
    userId: string;
    kind: JobRow['kind'];
    materialId?: string;
    topicId?: string;
    messageId?: string;
    setId?: string;
    attemptId?: string;
    summaryId?: string;
  },
): Promise<void> {
  await db.query(
    `insert into jobs (id, user_id, kind, material_id, topic_id, message_id, set_id, attempt_id, summary_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      randomUUID(),
      job.userId,
      job.kind,
      job.materialId ?? null,
      job.topicId ?? null,
      job.messageId ?? null,
      job.setId ?? null,
      job.attemptId ?? null,
      job.summaryId ?? null,
    ],
  );
}

