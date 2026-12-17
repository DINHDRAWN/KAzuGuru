/**
 * Milestone 5, "Done when": the 30-exercise quality check (SPEC, Quality check), with the real AI.
 * `npm run check:exercises`
 *
 * Starts the Docker test stack with the AI provider and key from `.env` (the key goes to the
 * test server only and is never printed), puts the PDFs from slides/ethics and slides/intro2llm
 * into two courses of a test account there, creates 15 exercises from each, and writes a review
 * page into data/quality-check/. You review every exercise by hand: correct, answerable from the
 * slides, linked to the right page. The check passes with 27 of 30 or more.
 *
 * The slides belong to the lecturers: they stay in slides/ (never committed) and on the test
 * stack. Afterwards the test stack goes back to the fake AI and the test account is removed.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { UPLOAD_CHUNK_BYTES, type Exercise, type ExerciseType } from '@kazuguru/shared';
import { hashPassword } from '../server/src/auth/password.ts';
import { ADMIN_URL, docker, TEST_ENV } from '../server/test/stack.ts';

const BASE = `http://127.0.0.1:${TEST_ENV.serverPort}`;
const PER_COURSE = 15;
/** Organisational documents, not course content: left out of the check. */
const LEFT_OUT = [/^HW Submission Steps\.pdf$/i];

const COURSES: { folder: string; name: string; language: 'de' | 'en'; types: ExerciseType[] }[] = [
  { folder: 'slides/ethics', name: 'Informatik und Gesellschaft (check)', language: 'de', types: ['multiple_choice', 'open_text'] },
  { folder: 'slides/intro2llm', name: 'Introduction to LLMs (check)', language: 'en', types: ['multiple_choice', 'numeric', 'open_text', 'code'] },
];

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

async function main() {
  const courses = COURSES.map((c) => ({
    ...c,
    files: (() => {
      try {
        return readdirSync(c.folder).filter((f) => f.toLowerCase().endsWith('.pdf') && !LEFT_OUT.some((r) => r.test(f)));
      } catch {
        return [];
      }
    })(),
  }));
  for (const c of courses) {
    if (c.files.length === 0) {
      console.error(`No PDF files in ${c.folder}. Put the course's slides there.`);
      process.exit(1);
    }
  }

  const ai = aiSettings();
  console.log(`Starting the test stack with ${ai.AI_PROVIDER ?? 'anthropic'} …`);
  docker(['up', '-d', '--build', '--wait'], { env: ai });

  const db = new pg.Client({ connectionString: ADMIN_URL });
  await db.connect();
  await db.query(`delete from accounts where login like 'quality-%'`);
  const account = { id: randomUUID(), login: `quality-${randomUUID().slice(0, 8)}`, password: `pw-${randomUUID()}` };
  await db.query('insert into accounts (id, login, password_hash, password_set_at, ai_limit_eur) values ($1, $2, $3, now(), 10)', [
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

    async function push(table: string, id: string, op: 'create' | 'update', fields: Record<string, unknown>) {
      const res = await fetch(`${BASE}/api/sync/push`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ entries: [{ change_id: randomUUID(), table, record_id: id, op, fields, changed_at: now() }] }),
      });
      const body = (await res.json()) as { rejected: unknown[] };
      if (!res.ok || body.rejected.length) throw new Error(`The test stack refused a ${table} record.`);
    }

    async function upload(courseId: string, path: string, name: string): Promise<string> {
      const data = readFileSync(path);
      const id = randomUUID();
      await push('materials', id, 'create', { created_at: now(), course_id: courseId, name, kind: 'slides', topic_ids: [], size: data.length, mime: 'application/pdf' });
      for (let offset = 0; offset < data.length; offset += UPLOAD_CHUNK_BYTES) {
        const res = await fetch(`${BASE}/api/uploads/${id}`, {
          method: 'PUT',
          headers: { cookie, 'content-type': 'application/octet-stream', 'upload-offset': String(offset) },
          body: new Uint8Array(data.subarray(offset, offset + UPLOAD_CHUNK_BYTES)),
        });
        if (!res.ok) throw new Error(`Uploading ${name} failed (HTTP ${res.status}).`);
      }
      return id;
    }

    const made: { course: (typeof courses)[number]; courseId: string; setId: string }[] = [];
    for (const course of courses) {
      const courseId = randomUUID();
      await push('courses', courseId, 'create', { created_at: now(), name: course.name, language: course.language, exam_date: null, archived: false });
      const ids: string[] = [];
      for (const file of course.files) {
        console.log(`Uploading ${course.folder}/${file} …`);
        ids.push(await upload(courseId, join(course.folder, file), file));
      }
      // Pages, and reading pages with little text by the AI.
      for (let waiting = true; waiting; await sleep(3000)) {
        const rows = (await db.query<{ id: string; name: string; status: string; error: string | null; step: string; progress_done: number; progress_total: number }>(
          'select id, name, status, error, step, progress_done, progress_total from materials where id = any($1::uuid[])',
          [ids],
        )).rows;
        for (const r of rows.filter((r) => r.status === 'waiting_for_approval')) await push('materials', r.id, 'update', { approved_at: now() });
        const failed = rows.filter((r) => r.status === 'failed');
        if (failed.length) throw new Error(`${failed[0]!.name} could not be processed: ${failed[0]!.error}`);
        waiting = rows.some((r) => r.status !== 'ready');
        const busy = rows.find((r) => r.status !== 'ready');
        if (busy) process.stdout.write(`\r  ${busy.name}: ${busy.step} ${busy.progress_done}/${busy.progress_total}        `);
      }
      console.log(`\n${course.name}: ${course.files.length} files ready. Creating ${PER_COURSE} exercises …`);
      const setId = randomUUID();
      await push('exercise_sets', setId, 'create', {
        created_at: now(),
        course_id: courseId,
        kind: 'practice',
        topic_ids: [],
        material_ids: ids,
        types: course.types,
        difficulty: 'exam',
        count: PER_COURSE,
        from_message_id: null,
      });
      made.push({ course, courseId, setId });
    }

    // Both sets are created on the server; one retry of the missing ones if a set fails.
    const retried = new Set<string>();
    for (let done = false; !done; await sleep(3000)) {
      const sets = (await db.query<{ id: string; status: string; ready: number; count: number; error: string | null }>(
        'select id, status, ready, count, error from exercise_sets where id = any($1::uuid[])',
        [made.map((m) => m.setId)],
      )).rows;
      process.stdout.write(`\r  ${sets.map((s) => `${s.ready}/${s.count} (${s.status})`).join(', ')}        `);
      for (const s of sets.filter((s) => s.status === 'failed' && !retried.has(s.id))) {
        console.log(`\n  ${s.error} Creating the missing ones once more …`);
        retried.add(s.id);
        await push('exercise_sets', s.id, 'update', { retry_at: now() });
      }
      done = sets.every((s) => s.status === 'done' || (s.status === 'failed' && retried.has(s.id)) || s.status === 'stopped');
    }
    console.log('');

    const exercises: (Exercise & { course: string })[] = [];
    for (const m of made) {
      const rows = (await db.query<Exercise>('select * from exercises where set_id = $1 order by created_at', [m.setId])).rows;
      exercises.push(...rows.map((e) => ({ ...e, course: m.course.name })));
    }
    const pageIds = [...new Set(exercises.flatMap((e) => e.source_page_ids))];
    const pages = new Map(
      (await db.query<{ id: string; name: string; page_number: number; text: string }>(
        'select p.id, m.name, p.page_number, p.text from pages p join materials m on m.id = p.material_id where p.id = any($1::uuid[])',
        [pageIds],
      )).rows.map((p) => [p.id, p]),
    );
    const cost = (await db.query<{ total: number }>('select coalesce(sum(cost), 0)::float8 as total from ai_usage where user_id = $1', [account.id])).rows[0]!.total;
    const model = ai.AI_MODEL_MAIN || (ai.AI_PROVIDER === 'gemini' ? 'gemini-3.8-flash' : 'claude-opus-5-5');

    mkdirSync('data/quality-check', { recursive: true });
    const file = resolve('data/quality-check', `review-${now().slice(0, 16).replace(/[:T]/g, '-')}.html`);
    writeFileSync(file, reviewPage(exercises, pages, { model, cost }));
    console.log(`${exercises.length} exercises are ready for your review. AI cost counted: €${cost.toFixed(2)}.`);
    console.log(`Open this file in your browser:\n  ${file}`);
    if (exercises.length < 2 * PER_COURSE) console.log(`Only ${exercises.length} of ${2 * PER_COURSE} exercises could be created.`);
  } finally {
    await db.query('delete from accounts where id = $1', [account.id]);
    await db.end();
    // The copy of the slides on the test stack goes too.
    rmSync(join('data/test-files', account.id), { recursive: true, force: true });
    console.log('Switching the test stack back to the fake AI …');
    docker(['up', '-d', '--wait']);
  }
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A page you open in the browser and tick; your ticks stay in that browser. */
function reviewPage(
  exercises: (Exercise & { course: string })[],
  pages: Map<string, { name: string; page_number: number; text: string }>,
  info: { model: string; cost: number },
): string {
  const cards = exercises
    .map((e, i) => {
      const [title, ...task] = e.prompt.split('\n');
      const s = e.solution as unknown as Record<string, unknown>;
      let solution = '';
      if (e.type === 'multiple_choice') {
        solution = `<ol type="A">${(e.options ?? []).map((o, k) => `<li${k === s.correct ? ' class="right"' : ''}>${esc(o)}${k === s.correct ? ' ✓' : ''}</li>`).join('')}</ol>`;
      } else if (e.type === 'numeric') {
        solution = `<p><b>${esc(s.value)}${s.unit ? ` ${esc(s.unit)}` : ''}</b> (tolerance ${esc(s.tolerance)})</p>`;
      } else {
        solution = `<pre>${esc(s.answer)}</pre>`;
      }
      const sources = e.source_page_ids
        .map((id) => pages.get(id))
        .filter(Boolean)
        .map((p) => `<details><summary>${esc(p!.name)}, page ${p!.page_number}</summary><pre>${esc(p!.text)}</pre></details>`)
        .join('');
      return `<article data-n="${i}">
  <h2>${i + 1}. ${esc(title)}</h2>
  <p class="meta">${esc(e.course)} · ${esc(e.type.replace('_', ' '))} · ${esc(e.points)} points</p>
  <p class="task">${esc(task.join('\n'))}</p>
  <h3>Solution</h3>${solution}
  ${s.explanation ? `<p class="meta">${esc(s.explanation)}</p>` : ''}
  <h3>Points scheme</h3><ul>${e.rubric.map((r) => `<li>${esc(r.criterion)} (${esc(r.points)})</li>`).join('')}</ul>
  <h3>Source pages</h3>${sources}
  <fieldset><legend>Your review</legend>
    <label><input type="checkbox" data-k="correct"> Correct</label>
    <label><input type="checkbox" data-k="answerable"> Answerable from the slides</label>
    <label><input type="checkbox" data-k="page"> Linked to the right page</label>
    <input type="text" data-k="note" placeholder="Note (optional)">
  </fieldset>
</article>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>KAzuGuru quality check</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font:16px/1.5 system-ui,sans-serif;max-width:760px;margin:0 auto;padding:16px;background:#fff;color:#131b2e}
article{border:1px solid #ccd;border-radius:8px;padding:12px 16px;margin:16px 0}
article.pass{border-color:#2f55d9;box-shadow:0 0 0 1px #2f55d9}
h2{margin:0 0 4px;font-size:19px}h3{margin:14px 0 4px;font-size:15px}
.meta{color:#556;font-size:14px;margin:0}.task{white-space:pre-wrap}
pre{white-space:pre-wrap;background:#f4f5f8;padding:8px;border-radius:6px;font-size:14px}
.right{font-weight:700}fieldset{border:0;padding:8px 0 0;display:flex;flex-wrap:wrap;gap:8px 16px}
fieldset input[type=text]{flex:1 1 100%;padding:6px}
#summary{position:sticky;top:0;background:#fff;padding:10px 0;border-bottom:1px solid #ccd;font-weight:700}
button{font:inherit;padding:6px 12px}
</style></head><body>
<h1>Quality check: ${exercises.length} exercises</h1>
<p>SPEC, Quality check: at least 27 of 30 must be correct, answerable from the slides and linked to the right page. Tick all three boxes for an exercise that is fine. Model: ${esc(info.model)}. AI cost counted: €${info.cost.toFixed(2)}. Your ticks are kept in this browser.</p>
<div id="summary"></div>
${cards}
<p><button id="copy">Copy the result</button></p>
<script>
const key = 'kazuguru-quality-' + document.title + ${JSON.stringify(now())};
const saved = JSON.parse(localStorage.getItem(key) || '{}');
const articles = [...document.querySelectorAll('article')];
for (const a of articles) for (const input of a.querySelectorAll('[data-k]')) {
  const v = saved[a.dataset.n + input.dataset.k];
  if (input.type === 'checkbox') input.checked = !!v; else input.value = v || '';
  input.addEventListener('input', update);
}
function update() {
  let pass = 0;
  const state = {};
  for (const a of articles) {
    let all = true;
    for (const input of a.querySelectorAll('[data-k]')) {
      state[a.dataset.n + input.dataset.k] = input.type === 'checkbox' ? input.checked : input.value;
      if (input.type === 'checkbox' && !input.checked) all = false;
    }
    a.classList.toggle('pass', all);
    if (all) pass++;
  }
  localStorage.setItem(key, JSON.stringify(state));
  const need = Math.ceil(articles.length * 0.9);
  document.getElementById('summary').textContent = pass + ' of ' + articles.length + ' pass. Needed: ' + need + '. ' + (pass >= need ? 'The check passes.' : '');
}
document.getElementById('copy').onclick = () => {
  const lines = articles.map((a) => {
    const v = (k) => a.querySelector('[data-k=' + k + ']');
    const bad = ['correct', 'answerable', 'page'].filter((k) => !v(k).checked);
    return (a.dataset.n * 1 + 1) + ': ' + (bad.length ? 'not ' + bad.join(', not ') : 'ok') + (v('note').value ? ' (' + v('note').value + ')' : '');
  });
  navigator.clipboard.writeText(document.getElementById('summary').textContent + '\\n' + lines.join('\\n'));
};
update();
</script></body></html>`;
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
