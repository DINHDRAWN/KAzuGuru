import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findQuote, type Summary } from '@kazuguru/shared';
import type { z } from 'zod';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeProvider } from './ai/fake.ts';
import { AiBusyError, type AiRequest, type AiUsage } from './ai/provider.ts';
import { changeOf, createAccount, loginDevice, pull, push, testServer, type Device, type TestServer } from '../test/helpers.ts';

/** Milestone 9: writing summaries (S1–S6; SPEC, AI design › Summaries) with the fake AI. */

let server: TestServer;
let files = '';
let device: Device;
let courseId: string;
let open: TestServer | null = null;

afterEach(async () => {
  if (open) await open.close();
  open = null;
  if (files) rmSync(files, { recursive: true, force: true });
  files = '';
});

async function setUp(provider: FakeProvider = new FakeProvider()) {
  files = mkdtempSync(join(tmpdir(), 'kazuguru-summary-'));
  server = await testServer({ filesDir: files, provider });
  open = server;
  const account = await createAccount(server.db);
  device = await loginDevice(server, 'laptop', account);
  courseId = randomUUID();
  await push(server, device, [
    changeOf('courses', courseId, 'create', { created_at: new Date().toISOString(), name: 'Language models', language: 'material', exam_date: null, archived: false }),
  ]);
  return provider;
}

const FILLER = 'Notes on this slide follow here for the lecture. '.repeat(57);

/** A slide deck as a text file: each page has a heading line, one definition and filler text. */
function deck(count: number, extra: (n: number) => string = () => ''): string[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const chapter = n <= 10 ? 'Tokenization' : n <= 20 ? 'Model input' : 'Attention';
    return `${chapter}\nTerm ${n} is the idea explained on slide ${n} of this deck. ${extra(n)}\n${FILLER}`;
  });
}

async function addFile(name: string, pages: string[]): Promise<string> {
  const id = randomUUID();
  const content = Buffer.from(pages.join('\n\n'), 'utf8');
  await push(server, device, [
    changeOf('materials', id, 'create', {
      created_at: new Date().toISOString(),
      course_id: courseId,
      name,
      kind: 'slides',
      topic_ids: [],
      size: content.length,
      mime: 'text/plain',
    }),
  ]);
  const res = await server.app.inject({
    method: 'PUT',
    url: `/api/uploads/${id}`,
    headers: { cookie: device.cookie, 'content-type': 'application/octet-stream', 'upload-offset': '0' },
    payload: content,
  });
  expect(res.statusCode).toBe(200);
  await server.worker.drain();
  const count = Number((await server.db.query('select count(*) from pages where material_id = $1', [id])).rows[0].count);
  expect(count).toBe(pages.length);
  return id;
}

async function ask(text: string, materialIds: string[], drain = true) {
  const id = randomUUID();
  const res = await push(server, device, [
    changeOf('messages', id, 'create', {
      created_at: new Date().toISOString(),
      course_id: courseId,
      conversation_id: randomUUID(),
      role: 'user',
      text,
      material_ids: materialIds,
      page_id: null,
    }),
  ]);
  expect(res.body.rejected).toEqual([]);
  if (drain) await server.worker.drain();
  return id;
}

/** The summary of a question, as a device receives it. */
async function summaryOf(questionId: string): Promise<Summary> {
  const records = (await pull(server, device)).body.records as { table: string; record: Summary }[];
  const summary = records.filter((r) => r.table === 'summaries' && r.record.reply_to === questionId).at(-1);
  expect(summary).toBeDefined();
  return summary!.record;
}

const terms = (summary: Summary) => summary.sections.flatMap((s) => s.entries.map((e) => e.term));
const batchRequests = (fake: FakeProvider) => fake.requests.filter((r) => JSON.stringify(r.content).includes('<summary_batch>'));

async function expectQuotesOnTheirPages(summary: Summary) {
  for (const source of summary.sources) {
    const page = (await server.db.query('select text from pages where id = $1', [source.page_id])).rows[0];
    expect(findQuote(page.text, source.quote), source.quote).not.toBeNull();
  }
}

describe('S1–S4: a summary of every page, in batches, with checked sources', () => {
  it('recognises a summary, reads all pages in batches of about 24,000 characters, and merges them', async () => {
    const fake = await setUp();
    const slides = await addFile('Slides 2.txt', deck(30, (n) => (n === 25 ? 'A TERM 3 is also mentioned again here. INVENT' : '')));
    const question = await ask('All terms and definitions in Slides 2.txt', [slides]);

    // S1: no answer in messages; a summary instead.
    const answers = await server.db.query(`select 1 from messages where reply_to = $1`, [question]);
    expect(answers.rowCount).toBe(0);
    const summary = await summaryOf(question);
    expect(summary).toMatchObject({ title: 'Terms and definitions', status: 'ready', pages_total: 30, pages_read: 30, missing_pages: [], saved: true });
    expect(summary.reading_from).toBeNull();

    // S2: in batches, one per job run; none longer than the batch size.
    const batches = batchRequests(fake);
    expect(batches).toHaveLength(4);
    for (const request of batches) expect(JSON.stringify(request.content).length).toBeLessThan(24_000 + 6_000);
    const job = (await server.db.query(`select progress, status from jobs where kind = 'summary'`)).rows[0];
    expect(job).toEqual({ progress: 3, status: 'done' });

    // Terms from all parts of the deck; S4: a term found twice is listed once, with both sources.
    const all = terms(summary);
    expect(all).toHaveLength(30);
    expect(all).toContain('Term 1');
    expect(all).toContain('Term 30');
    const term3 = summary.sections.flatMap((s) => s.entries).find((e) => e.term === 'Term 3')!;
    expect(term3.sources).toHaveLength(2);
    // Sections in the order of the pages.
    expect(summary.sections.map((s) => s.heading)).toEqual(['Tokenization', 'Model input', 'Attention']);
    // S3: the invented entry is gone; every quote is on its page.
    expect(all).not.toContain('Invented term');
    await expectQuotesOnTheirPages(summary);
    expect(summary.sources.map((s) => s.number)).toEqual(summary.sources.map((_, i) => i + 1));

    // AI design step 7: counted as Summaries.
    const spent = await server.db.query<{ purpose: string; calls: number }>(
      `select purpose, count(*)::int as calls from ai_usage where purpose in ('answering', 'summaries') group by purpose order by purpose`,
    );
    expect(spent.rows).toEqual([
      { purpose: 'answering', calls: 1 },
      { purpose: 'summaries', calls: 4 },
    ]);
  });

  it('answers questions as before (A1–A8 unchanged)', async () => {
    await setUp();
    const slides = await addFile('Slides 2.txt', deck(3));
    const question = await ask('Which idea is explained on slide 2 of this deck?', [slides]);
    const answer = await server.db.query<{ outcome: string }>(`select outcome from messages where reply_to = $1`, [question]);
    expect(answer.rows[0]?.outcome).toBe('answered');
    expect((await server.db.query('select 1 from summaries')).rowCount).toBe(0);
  });

  it('reads only the ticked files (rule 3)', async () => {
    const fake = await setUp();
    const ticked = await addFile('Slides 1.txt', deck(3));
    await addFile('Secret.txt', ['Secret\nSecret term is something the AI must never see.']);
    const question = await ask('All terms and definitions', [ticked]);
    const summary = await summaryOf(question);
    expect(summary.pages_total).toBe(3);
    expect(batchRequests(fake).map((r) => JSON.stringify(r.content)).join('')).not.toContain('Secret term');
  });
});

/** Calls a function after the first batch of a summary was written by the fake AI. */
class AfterFirstBatch extends FakeProvider {
  then: (() => Promise<void>) | null = null;
  override async generateStructured<T>(request: AiRequest, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }> {
    const result = await super.generateStructured(request, schema);
    if (JSON.stringify(request.content).includes('<summary_batch>') && this.then) {
      const then = this.then;
      this.then = null;
      await then();
    }
    return result;
  }
}

describe('S2, S6: stop, continue, and failed batches', () => {
  it('Stop keeps the finished part; Continue reads the rest', async () => {
    const fake = (await setUp(new AfterFirstBatch())) as AfterFirstBatch;
    const slides = await addFile('Slides 2.txt', deck(30));
    const question = randomUUID();
    fake.then = async () => {
      const summary = (await server.db.query<{ id: string }>('select id from summaries where reply_to = $1', [question])).rows[0]!;
      await push(server, device, [changeOf('summaries', summary.id, 'update', { stop_at: new Date().toISOString() })]);
    };
    await push(server, device, [
      changeOf('messages', question, 'create', {
        created_at: new Date().toISOString(),
        course_id: courseId,
        conversation_id: randomUUID(),
        role: 'user',
        text: 'All terms and definitions',
        material_ids: [slides],
        page_id: null,
      }),
    ]);
    await server.worker.drain();
    let summary = await summaryOf(question);
    expect(summary).toMatchObject({ status: 'stopped', pages_read: 8, reading_from: null });
    expect(terms(summary)).toEqual(Array.from({ length: 8 }, (_, i) => `Term ${i + 1}`));
    expect(batchRequests(fake)).toHaveLength(1);

    await push(server, device, [changeOf('summaries', summary.id, 'update', { retry_at: new Date().toISOString() })]);
    await server.worker.drain();
    summary = await summaryOf(question);
    expect(summary).toMatchObject({ status: 'ready', pages_read: 30, missing_pages: [] });
    expect(terms(summary)).toHaveLength(30);
    expect(batchRequests(fake)).toHaveLength(4);
  });

  it('tries a failed batch once more, then lists its pages as missing, and reads only those again', async () => {
    const fake = await setUp();
    const slides = await addFile('Slides 2.txt', deck(30, (n) => (n === 12 ? 'FAILBATCH' : '')));
    const question = await ask('All terms and definitions', [slides]);
    let summary = await summaryOf(question);
    // Pages 9–16 are one batch; it failed twice. The other entries are kept.
    expect(summary.status).toBe('ready');
    expect(summary.missing_pages).toHaveLength(8);
    expect(terms(summary)).toHaveLength(22);
    expect(batchRequests(fake)).toHaveLength(5);
    const missing = await server.db.query<{ page_number: number }>('select page_number from pages where id = any($1::uuid[]) order by page_number', [
      summary.missing_pages,
    ]);
    expect(missing.rows.map((r) => r.page_number)).toEqual([9, 10, 11, 12, 13, 14, 15, 16]);

    // The AI works again: only the missing pages are read.
    await server.db.query(`update pages set text = replace(text, 'FAILBATCH', '') where material_id = $1`, [slides]);
    await push(server, device, [changeOf('summaries', summary.id, 'update', { retry_at: new Date().toISOString() })]);
    await server.worker.drain();
    summary = await summaryOf(question);
    expect(summary).toMatchObject({ status: 'ready', pages_read: 30, missing_pages: [] });
    expect(terms(summary)).toEqual(Array.from({ length: 30 }, (_, i) => `Term ${i + 1}`));
    expect(batchRequests(fake)).toHaveLength(6);
    await expectQuotesOnTheirPages(summary);
  });

  it('waits and tries again when the provider is busy (HTTP 429), without losing the batch', async () => {
    class BusyOnce extends FakeProvider {
      busy = true;
      override async generateStructured<T>(request: AiRequest, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }> {
        if (this.busy && JSON.stringify(request.content).includes('<summary_batch>')) {
          this.busy = false;
          throw new AiBusyError(60_000);
        }
        return super.generateStructured(request, schema);
      }
    }
    await setUp(new BusyOnce());
    const slides = await addFile('Slides 2.txt', deck(10));
    const question = await ask('All terms and definitions', [slides]);
    let summary = await summaryOf(question);
    expect(summary.status).toBe('writing');
    expect(summary.error).toMatch(/busy/);
    expect(summary.missing_pages).toEqual([]);

    await server.db.query(`update jobs set run_after = now() where kind = 'summary'`);
    await server.worker.drain();
    summary = await summaryOf(question);
    expect(summary).toMatchObject({ status: 'ready', pages_read: 10, missing_pages: [], error: null });
    expect(terms(summary)).toHaveLength(10);
  });

  it('stops at the monthly limit and says why (rule 6)', async () => {
    // The question's first call fits; then the limit is used up.
    class LimitAfterFirstCall extends FakeProvider {
      override async generateStructured<T>(request: AiRequest, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }> {
        const result = await super.generateStructured(request, schema);
        if (JSON.stringify(request.content).includes('<sample>')) await server.db.query(`update accounts set ai_limit_eur = 0`);
        return result;
      }
    }
    await setUp(new LimitAfterFirstCall());
    const slides = await addFile('Slides 2.txt', deck(10));
    const question = await ask('All terms and definitions', [slides]);
    const summary = await summaryOf(question);
    expect(summary.status).toBe('writing');
    expect(summary.pages_read).toBe(0);
    expect(summary.error).toMatch(/monthly AI limit/);
    const job = (await server.db.query(`select status from jobs where kind = 'summary'`)).rows[0];
    expect(job.status).toBe('waiting_for_budget');
  });
});
