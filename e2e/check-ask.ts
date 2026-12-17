/**
 * Milestone 4, "Done when", with the real AI: `npm run check:ask`.
 *
 * Starts the Docker test stack with the AI provider and key from `.env` (the key is passed to the
 * test server only and never printed), puts the invented test course (e2e/ask-course.ts) into a
 * test account there, asks its 20 answerable and 5 unanswerable questions, and checks:
 * - an answerable question gets an answer with a source on the right page, and every quote of it
 *   is word for word on its page;
 * - an unanswerable question gets "Your files do not answer this".
 * Afterwards the test stack goes back to the fake AI and the test account is removed. Only the
 * invented test course is sent to the AI provider, never your own files.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { findQuote, type MessageSource } from '@kazuguru/shared';
import { hashPassword } from '../server/src/auth/password.ts';
import { ADMIN_URL, docker, TEST_ENV } from '../server/test/stack.ts';
import { ANSWERABLE, ASK_FILE, askCoursePages, UNANSWERABLE } from './ask-course.ts';
import { makePdf } from './pdf.ts';

const BASE = `http://127.0.0.1:${TEST_ENV.serverPort}`;
const ANSWER_TIMEOUT_MS = 10 * 60_000;

function aiSettings(): Record<string, string> {
  let text = '';
  try {
    text = readFileSync('.env', 'utf8');
  } catch {
    // No .env: handled below.
  }
  const settings: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^(AI_PROVIDER|AI_API_KEY|AI_MODEL_LABELS|AI_MODEL_MAIN)=(.*)$/.exec(line.trim());
    if (match) settings[match[1]!] = match[2]!.trim();
  }
  if (!settings.AI_API_KEY || !['anthropic', 'gemini'].includes(settings.AI_PROVIDER ?? 'anthropic')) {
    console.error('Put AI_PROVIDER (anthropic or gemini) and AI_API_KEY into .env first. See README, "The AI".');
    process.exit(1);
  }
  return settings;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const ai = aiSettings();
  const provider = ai.AI_PROVIDER ?? 'anthropic';
  console.log(`Starting the test stack with ${provider} …`);
  docker(['up', '-d', '--build', '--wait'], { env: ai });

  const db = new pg.Client({ connectionString: ADMIN_URL });
  await db.connect();
  // An earlier check that was interrupted may have left its account behind.
  await db.query(`delete from accounts where login like 'check-%'`);
  const account = { id: randomUUID(), login: `check-${randomUUID().slice(0, 8)}`, password: `pw-${randomUUID()}` };
  await db.query('insert into accounts (id, login, password_hash, password_set_at) values ($1, $2, $3, now())', [
    account.id,
    account.login,
    await hashPassword(account.password),
  ]);

  try {
    // Log in as a device, like the app.
    const login = await fetch(`${BASE}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login: account.login, password: account.password, device: { id: randomUUID(), kind: 'laptop' } }),
    });
    if (!login.ok) throw new Error(`Login on the test stack failed (HTTP ${login.status}).`);
    const cookie = /kazuguru_session=[^;]+/.exec(login.headers.get('set-cookie') ?? '')![0];

    async function push(table: string, id: string, fields: Record<string, unknown>) {
      const res = await fetch(`${BASE}/api/sync/push`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ entries: [{ change_id: randomUUID(), table, record_id: id, op: 'create', fields, changed_at: new Date().toISOString() }] }),
      });
      const body = (await res.json()) as { rejected: unknown[] };
      if (!res.ok || body.rejected.length) throw new Error(`The test stack refused a ${table} record.`);
    }

    // The test course and its script.
    const courseId = randomUUID();
    const materialId = randomUUID();
    const pdf = makePdf(askCoursePages());
    const now = () => new Date().toISOString();
    await push('courses', courseId, { created_at: now(), name: 'Statistics (check)', language: 'material', exam_date: null, archived: false });
    await push('materials', materialId, {
      created_at: now(),
      course_id: courseId,
      name: ASK_FILE,
      kind: 'script',
      topic_ids: [],
      size: pdf.length,
      mime: 'application/pdf',
    });
    const upload = await fetch(`${BASE}/api/uploads/${materialId}`, {
      method: 'PUT',
      headers: { cookie, 'content-type': 'application/octet-stream', 'upload-offset': '0' },
      body: new Uint8Array(pdf),
    });
    if (!upload.ok) throw new Error(`Uploading the test script failed (HTTP ${upload.status}).`);
    for (let status = ''; status !== 'ready'; await sleep(1000)) {
      const row = (await db.query<{ status: string; error: string | null }>('select status, error from materials where id = $1', [materialId])).rows[0]!;
      status = row.status;
      if (status === 'failed') throw new Error(`The test script could not be processed: ${row.error}`);
    }
    const pages = new Map(
      (await db.query<{ id: string; page_number: number; text: string }>('select id, page_number, text from pages where material_id = $1', [materialId])).rows.map(
        (p) => [p.id, p],
      ),
    );

    const questions = [
      ...ANSWERABLE.map((q) => ({ question: q.question, pages: q.pages, answerable: true })),
      ...UNANSWERABLE.map((question) => ({ question, pages: [] as number[], answerable: false })),
    ];
    let passed = 0;
    for (const [i, q] of questions.entries()) {
      const id = randomUUID();
      // Each question in a conversation of its own, so one answer cannot help another.
      await push('messages', id, {
        created_at: now(),
        course_id: courseId,
        conversation_id: randomUUID(),
        role: 'user',
        text: q.question,
        material_ids: [materialId],
        page_id: null,
      });
      const started = Date.now();
      let answer: { outcome: string; text: string; sources: MessageSource[] } | undefined;
      while (!answer && Date.now() - started < ANSWER_TIMEOUT_MS) {
        await sleep(1500);
        answer = (await db.query(`select outcome, text, sources from messages where reply_to = $1 and role = 'assistant'`, [id])).rows[0];
      }

      let problem = '';
      if (!answer) problem = 'no answer within 10 minutes';
      else if (answer.outcome === 'failed') problem = `failed: ${answer.text}`;
      else if (!q.answerable && answer.outcome !== 'not_answered') problem = 'answered, but the files do not answer it';
      else if (q.answerable && answer.outcome !== 'answered') problem = 'not answered, but page ' + q.pages[0] + ' answers it';
      else if (q.answerable) {
        const onPages = answer.sources.map((s) => pages.get(s.page_id)?.page_number ?? 0);
        const wrongQuote = answer.sources.find((s) => !findQuote(pages.get(s.page_id)?.text ?? '', s.quote));
        if (wrongQuote) problem = `a quote is not on its page: “${wrongQuote.quote}”`;
        else if (!onPages.some((n) => q.pages.includes(n))) problem = `sources on pages ${onPages.join(', ')}, expected page ${q.pages[0]}`;
      }
      if (!problem) passed++;
      const label = q.answerable ? `page ${q.pages[0]}` : 'not in the files';
      console.log(`${problem ? '✗' : '✓'} ${String(i + 1).padStart(2)}. ${q.question} (${label})${problem ? `\n      ${problem}` : ''}`);
      if (problem && answer?.outcome === 'answered') console.log(`      Answer: ${answer.text}`);
    }

    const cost = (await db.query<{ total: number }>('select coalesce(sum(cost), 0)::float8 as total from ai_usage where user_id = $1', [account.id])).rows[0]!.total;
    console.log(`\n${passed} of ${questions.length} passed. AI cost counted: €${cost.toFixed(2)}${provider === 'gemini' ? ' (at paid prices; nothing is charged on the free tier)' : ''}.`);
    process.exitCode = passed === questions.length ? 0 : 1;
  } finally {
    await db.query('delete from accounts where id = $1', [account.id]);
    await db.end();
    console.log('Switching the test stack back to the fake AI …');
    docker(['up', '-d', '--wait']);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  try {
    docker(['up', '-d', '--wait']);
  } catch {
    // Already reported.
  }
  process.exit(1);
});
