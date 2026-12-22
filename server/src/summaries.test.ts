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
});
