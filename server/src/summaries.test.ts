import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeOf, createAccount, loginDevice, pull, push, testServer, type TestServer } from '../test/helpers.ts';
import { serverStamps } from './sync/server-write.ts';

let server: TestServer;
let account: Awaited<ReturnType<typeof createAccount>>;

beforeEach(async () => {
  server = await testServer();
  account = await createAccount(server.db);
});
afterEach(async () => server.close());

/** A summary as the server writes it, with its server-only reading plan. */
async function insertSummary(extra: Record<string, unknown> = {}) {
  const id = randomUUID();
  const now = new Date().toISOString();
  const fields: Record<string, unknown> = {
    course_id: randomUUID(),
    conversation_id: randomUUID(),
    reply_to: randomUUID(),
    title: 'Terms and definitions',
    material_ids: [randomUUID()],
    status: 'writing',
    pages_total: 112,
    pages_read: 40,
    sections: JSON.stringify([{ heading: 'Tokenization', entries: [{ term: 'Token', text: 'The smallest unit of text.', sources: [1] }] }]),
    sources: JSON.stringify([{ number: 1, page_id: randomUUID(), quote: 'A token is the smallest unit.' }]),
    plan: JSON.stringify({ entries: 'secret plan' }),
    page_ids: [randomUUID()],
    next_index: 40,
    created_at: now,
    updated_at: now,
    ...extra,
  };
  fields.field_times = serverStamps([...Object.keys(fields), 'saved']);
  const columns = Object.keys(fields);
  const placeholders = columns.map((_, i) => '$' + (i + 3));
  await server.db.query(`insert into summaries (id, user_id, ${columns.join(', ')}) values ($1, $2, ${placeholders.join(', ')})`, [
    id,
    account.id,
    ...Object.values(fields),
  ]);
  return id;
}

describe('summaries sync like messages (milestone 9)', () => {
  it('reach every device, without the server-only reading plan', async () => {
    const id = await insertSummary();
    const phone = await loginDevice(server, 'iphone', account);
    const { body } = await pull(server, phone);
    const summary = body.records.find((r: { table: string }) => r.table === 'summaries')?.record;
    expect(summary).toMatchObject({
      id,
      title: 'Terms and definitions',
      status: 'writing',
      pages_total: 112,
      pages_read: 40,
      saved: true,
      missing_pages: [],
      sections: [{ heading: 'Tokenization', entries: [{ term: 'Token', text: 'The smallest unit of text.', sources: [1] }] }],
    });
    expect(summary).not.toHaveProperty('plan');
    expect(summary).not.toHaveProperty('page_ids');
    expect(summary).not.toHaveProperty('next_index');
  });

  it('cannot be created or rewritten by a device; it can only save, stop, continue and delete', async () => {
    const id = await insertSummary();
    const phone = await loginDevice(server, 'iphone', account);
    const created = changeOf('summaries', randomUUID(), 'create', { saved: true });
    const rewritten = changeOf('summaries', id, 'update', { title: 'Mine now' });
    const res = await push(server, phone, [created, rewritten]);
    expect(res.body.rejected.map((r: { change_id: string }) => r.change_id)).toEqual([created.change_id, rewritten.change_id]);
    expect(Number((await server.db.query('select count(*) from summaries')).rows[0].count)).toBe(1);

    const stopAt = new Date().toISOString();
    const ok = await push(server, phone, [changeOf('summaries', id, 'update', { saved: false, stop_at: stopAt })]);
    expect(ok.body.rejected).toEqual([]);
    const row = (await server.db.query('select title, saved, stop_at from summaries where id = $1', [id])).rows[0];
    expect(row).toEqual({ title: 'Terms and definitions', saved: false, stop_at: stopAt });
  });

  it('a set of flashcards keeps the summary it was made from (S7)', async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const summaryId = randomUUID();
    const setId = randomUUID();
    await push(server, phone, [
      changeOf('exercise_sets', setId, 'create', {
        created_at: new Date().toISOString(),
        course_id: randomUUID(),
        kind: 'practice',
        topic_ids: [],
        material_ids: [randomUUID()],
        types: [],
        difficulty: 'exam',
        count: 1,
        from_message_id: null,
        from_summary_id: summaryId,
      }),
    ]);
    const row = (await server.db.query('select from_summary_id from exercise_sets where id = $1', [setId])).rows[0];
    expect(row?.from_summary_id).toBe(summaryId);
  });

  it('a device makes flashcards itself: no AI job, the set is complete, and only flashcards can be made (S7, E2)', async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const courseId = randomUUID();
    const setId = randomUUID();
    const card = randomUUID();
    const now = new Date().toISOString();
    const flashcard = {
      created_at: now,
      course_id: courseId,
      set_id: setId,
      topic_id: null,
      type: 'flashcard',
      difficulty: 'exam',
      prompt: 'Context window',
      options: null,
      solution: { definition: 'The largest number of tokens.', explanation: '', summary_title: 'Terms and definitions', section: 'Model input', quote: 'q' },
      rubric: [{ points: 1, criterion: 'Knew the definition' }],
      points: 1,
      source_page_ids: [randomUUID()],
      status: 'ready',
    };
    const res = await push(server, phone, [
      changeOf('exercise_sets', setId, 'create', {
        created_at: now,
        course_id: courseId,
        kind: 'practice',
        topic_ids: [],
        material_ids: [randomUUID()],
        types: [],
        difficulty: 'exam',
        count: 120,
        from_message_id: null,
        from_summary_id: randomUUID(),
      }),
      changeOf('exercises', card, 'create', flashcard),
      // The AI's exercise types are written by the server only.
      changeOf('exercises', randomUUID(), 'create', { ...flashcard, type: 'open_text' }),
      // More than 50 exercises only for flashcards.
      changeOf('exercise_sets', randomUUID(), 'create', {
        created_at: now,
        course_id: courseId,
        kind: 'practice',
        topic_ids: [],
        material_ids: [randomUUID()],
        types: [],
        difficulty: 'exam',
        count: 120,
        from_message_id: null,
      }),
      changeOf('attempts', randomUUID(), 'create', {
        created_at: now,
        exercise_id: card,
        course_id: courseId,
        exam_run_id: null,
        answer: { knew: true },
        has_photo: false,
        grading_status: 'self_graded',
        max_points: 1,
        self_score: 1,
      }),
    ]);
    expect(res.body.confirmed).toHaveLength(3);
    expect(res.body.rejected).toHaveLength(2);
    const set = (await server.db.query('select status, ready from exercise_sets where id = $1', [setId])).rows[0];
    expect(set).toEqual({ status: 'done', ready: 120 });
    expect((await server.db.query(`select 1 from jobs where set_id = $1`, [setId])).rowCount).toBe(0);
    const stored = (await server.db.query('select type, rubric, solution from exercises where id = $1', [card])).rows[0];
    expect(stored).toEqual({ type: 'flashcard', rubric: flashcard.rubric, solution: flashcard.solution });
    const { body } = await pull(server, phone);
    expect(body.records.filter((r: { table: string }) => r.table === 'exercises')).toHaveLength(1);
  });
});
