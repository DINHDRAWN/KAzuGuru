/**
 * Milestone 9, "Done when", with the real AI: `npm run check:summary -- <slide deck.pdf>`.
 *
 * Starts the Docker test stack with the AI provider and key from `.env` (the key is passed to the
 * test server only and never printed), uploads the given slide deck into a test account there,
 * asks for "All terms and definitions" and checks:
 * - the summary reads every page, and lists terms from all parts of the deck (each third);
 * - every quote of the summary is word for word on its page.
 * Afterwards the test stack goes back to the fake AI and the test account is removed. The deck is
 * sent to the AI provider: use only a file you may send there.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import pg from 'pg';
import { findQuote, UPLOAD_CHUNK_BYTES, type Summary } from '@kazuguru/shared';
import { hashPassword } from '../server/src/auth/password.ts';
import { ADMIN_URL, docker, TEST_ENV } from '../server/test/stack.ts';

const BASE = `http://127.0.0.1:${TEST_ENV.serverPort}`;
const PROCESS_TIMEOUT_MS = 30 * 60_000;
const SUMMARY_TIMEOUT_MS = 60 * 60_000;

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
  const file = process.argv[2];
  if (!file || !file.toLowerCase().endsWith('.pdf')) {
    console.error('Name a slide deck: npm run check:summary -- "path/to/slides.pdf"');
    process.exit(1);
  }
  const pdf = readFileSync(file);
  const name = basename(file);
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
    const login = await fetch(`${BASE}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login: account.login, password: account.password, device: { id: randomUUID(), kind: 'laptop' } }),
    });
    if (!login.ok) throw new Error(`Login on the test stack failed (HTTP ${login.status}).`);
    const cookie = /kazuguru_session=[^;]+/.exec(login.headers.get('set-cookie') ?? '')![0];

    async function push(table: string, id: string, fields: Record<string, unknown>, op: 'create' | 'update' = 'create') {
      const res = await fetch(`${BASE}/api/sync/push`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ entries: [{ change_id: randomUUID(), table, record_id: id, op, fields, changed_at: new Date().toISOString() }] }),
      });
      const body = (await res.json()) as { rejected: unknown[] };
      if (!res.ok || body.rejected.length) throw new Error(`The test stack refused a ${table} record.`);
    }

    const courseId = randomUUID();
    const materialId = randomUUID();
    const now = () => new Date().toISOString();
    await push('courses', courseId, { created_at: now(), name: 'Summary check', language: 'material', exam_date: null, archived: false });
    await push('materials', materialId, { created_at: now(), course_id: courseId, name, kind: 'slides', topic_ids: [], size: pdf.length, mime: 'application/pdf' });
    // In pieces, like the app.
    for (let offset = 0; offset < pdf.length; offset += UPLOAD_CHUNK_BYTES) {
      const upload = await fetch(`${BASE}/api/uploads/${materialId}`, {
        method: 'PUT',
        headers: { cookie, 'content-type': 'application/octet-stream', 'upload-offset': String(offset) },
        body: new Uint8Array(pdf.subarray(offset, offset + UPLOAD_CHUNK_BYTES)),
      });
      if (!upload.ok) throw new Error(`Uploading the deck failed (HTTP ${upload.status}).`);
    }
    console.log(`Processing ${name} …`);
    const processStart = Date.now();
    for (let status = ''; status !== 'ready'; await sleep(2000)) {
      const row = (await db.query<{ status: string; error: string | null }>('select status, error from materials where id = $1', [materialId])).rows[0]!;
      status = row.status;
      // A large file asks before it is read, as in the app (SPEC, Cost): approved here.
      if (status === 'waiting_for_approval') await push('materials', materialId, { approved_at: now() }, 'update');
      if (status === 'failed') throw new Error(`The deck could not be processed: ${row.error}`);
      if (Date.now() - processStart > PROCESS_TIMEOUT_MS) throw new Error('The deck was not processed within 30 minutes.');
    }
    const pageRows = (await db.query<{ id: string; page_number: number; text: string }>('select id, page_number, text from pages where material_id = $1', [materialId])).rows;
    const pages = new Map(pageRows.map((p) => [p.id, p]));
    const total = pageRows.length;
    console.log(`${total} pages. Asking for all terms and definitions …`);

    const question = randomUUID();
    const started = Date.now();
    await push('messages', question, {
      created_at: now(),
      course_id: courseId,
      conversation_id: randomUUID(),
      role: 'user',
      text: `All terms and definitions in ${name}`,
      material_ids: [materialId],
      page_id: null,
    });
    let summary: Summary | undefined;
    let shown = '';
    for (;;) {
      await sleep(3000);
      summary = (await db.query<Summary>('select * from summaries where reply_to = $1', [question])).rows[0];
      const answer = (await db.query<{ outcome: string; text: string }>(`select outcome, text from messages where reply_to = $1 and role = 'assistant'`, [question])).rows[0];
      if (answer) throw new Error(`The question got an answer instead of a summary (${answer.outcome}).`);
      if (summary) {
        const line = `  ${summary.status}: ${summary.pages_read} of ${summary.pages_total} pages${summary.error ? ` (${summary.error})` : ''}`;
        if (line !== shown) console.log(line);
        shown = line;
        if (summary.status !== 'writing') break;
      }
      if (Date.now() - started > SUMMARY_TIMEOUT_MS) throw new Error('The summary was not finished within an hour.');
    }

    const problems: string[] = [];
    if (summary!.status !== 'ready') problems.push(`the summary ended as "${summary!.status}": ${summary!.error ?? ''}`);
    if (summary!.pages_read !== total) problems.push(`${summary!.pages_read} of ${total} pages read`);
    if (summary!.missing_pages.length) problems.push(`${summary!.missing_pages.length} pages could not be read`);

    // Every quote is on its page.
    const wrong = summary!.sources.filter((s) => !findQuote(pages.get(s.page_id)?.text ?? '', s.quote));
    for (const source of wrong) problems.push(`a quote is not on its page: “${source.quote}”`);

    // Terms from all parts of the deck: each third has some.
    const entries = summary!.sections.flatMap((s) => s.entries);
    const numberPage = new Map(summary!.sources.map((s) => [s.number, pages.get(s.page_id)?.page_number ?? 0]));
    const thirds = [0, 0, 0];
    for (const entry of entries) {
      const first = Math.min(...entry.sources.map((n) => numberPage.get(n) ?? 0));
      thirds[Math.min(2, Math.floor(((first - 1) * 3) / total))]!++;
    }
    const parts = ['first', 'middle', 'last'];
    thirds.forEach((count, i) => {
      if (count === 0) problems.push(`no terms from the ${parts[i]} third of the deck`);
    });
    const terms = entries.filter((e) => e.term !== null).length;

    console.log(`\n${summary!.title}: ${summary!.sections.length} sections, ${entries.length} entries (${terms} terms), ${summary!.sources.length} sources.`);
    console.log(`Terms by part of the deck: first third ${thirds[0]}, middle ${thirds[1]}, last ${thirds[2]}.`);
    console.log(`Every quote on its page: ${wrong.length === 0 ? 'yes' : `no, ${wrong.length} not`} (${summary!.sources.length} checked).`);
    for (const section of summary!.sections) {
      console.log(`\n${section.heading}`);
      for (const entry of section.entries.slice(0, 4)) console.log(`  ${entry.term ? `${entry.term} – ` : ''}${entry.text} [${entry.sources.join(', ')}]`);
      if (section.entries.length > 4) console.log(`  … ${section.entries.length - 4} more`);
    }
    const cost = (await db.query<{ purpose: string; total: number }>(
      `select purpose, coalesce(sum(cost), 0)::float8 as total from ai_usage where user_id = $1 group by purpose order by purpose`,
      [account.id],
    )).rows;
    const minutes = ((Date.now() - started) / 60_000).toFixed(1);
    console.log(`\nWritten in ${minutes} minutes. AI cost counted: ${cost.map((c) => `${c.purpose} €${c.total.toFixed(3)}`).join(', ')}${provider === 'gemini' ? ' (at paid prices; nothing is charged on the free tier)' : ''}.`);
    if (problems.length) console.log(`\n✗ ${problems.join('\n✗ ')}`);
    else console.log('\n✓ Milestone 9 done when: terms from all parts of the deck, and every quote is on its page.');
    process.exitCode = problems.length ? 1 : 0;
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
