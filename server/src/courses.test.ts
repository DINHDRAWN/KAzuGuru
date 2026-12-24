/** C6: the icon and colour of a course, and what an app from before milestone 10 gets. Test data lives only here. */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changeOf, createAccount, loginDevice, pull, push, testServer, type TestServer } from '../test/helpers.ts';
import { SERVER_ID } from './sync/server-write.ts';

let server: TestServer;
let account: Awaited<ReturnType<typeof createAccount>>;

beforeEach(async () => {
  server = await testServer();
  account = await createAccount(server.db);
});
afterEach(async () => server.close());

/** A course as an app from before milestone 10 sends it: no icon and no colour. */
const oldCourse = (name: string) => ({ created_at: new Date().toISOString(), name, language: 'material', exam_date: null, archived: false });

async function looks() {
  return (await server.db.query<{ name: string; icon: string; color: string }>('select name, icon, color from courses order by created_at, name')).rows;
}

describe('C6: icon and colour', () => {
  it('a course from an app made before icons and colours is still taken, and the server gives it the book and the first free colour', async () => {
    const phone = await loginDevice(server, 'android', account);
    const first = randomUUID();
    const second = randomUUID();
    expect((await push(server, phone, [changeOf('courses', first, 'create', oldCourse('Ethics'))])).body.rejected).toEqual([]);
    expect((await push(server, phone, [changeOf('courses', second, 'create', oldCourse('Statistics'))])).body.rejected).toEqual([]);
    expect(await looks()).toEqual([
      { name: 'Ethics', icon: 'book', color: 'blue' },
      { name: 'Statistics', icon: 'book', color: 'teal' },
    ]);

    // Every device gets both, as a change made by the server.
    const laptop = await loginDevice(server, 'laptop', account);
    const records = (await pull(server, laptop)).body.records.filter((r: { table: string }) => r.table === 'courses');
    for (const { record } of records) {
      expect(record.field_times.icon).toMatch(new RegExp(`#${SERVER_ID}$`));
      expect(record.field_times.color).toMatch(new RegExp(`#${SERVER_ID}$`));
    }
  });

  it('syncs a chosen icon and colour like the name, and refuses one that does not exist', async () => {
    const phone = await loginDevice(server, 'android', account);
    const id = randomUUID();
    await push(server, phone, [changeOf('courses', id, 'create', { ...oldCourse('Networks'), icon: 'network', color: 'violet' })]);
    expect(await looks()).toEqual([{ name: 'Networks', icon: 'network', color: 'violet' }]);

    await push(server, phone, [changeOf('courses', id, 'update', { icon: 'chip', color: 'teal' })]);
    const laptop = await loginDevice(server, 'laptop', account);
    const course = (await pull(server, laptop)).body.records.find((r: { table: string }) => r.table === 'courses');
    expect(course.record).toMatchObject({ icon: 'chip', color: 'teal' });
    expect(course.record.field_times.icon).toMatch(new RegExp(`#${phone.id}$`));

    // Red is never a course colour (V3).
    const refused = await push(server, phone, [changeOf('courses', id, 'update', { color: 'red' })]);
    expect(refused.body.rejected).toEqual([expect.objectContaining({ reason: 'invalid fields' })]);
    expect(await looks()).toEqual([{ name: 'Networks', icon: 'chip', color: 'teal' }]);
  });

  it('migration 008 gives courses from before the book and different colours, in the order they were made, once for all devices', async () => {
    const day = (d: number) => `2026-12-0${d}T10:00:00.000Z`;
    const insert = (name: string, created: string, deleted: string | null) =>
      server.db.query(
        `insert into courses (id, user_id, name, language, exam_date, archived, created_at, updated_at, deleted_at, field_times)
         values ($1, $2, $3, 'material', null, false, $4, $4, $5, $6)`,
        [randomUUID(), account.id, name, created, deleted, { name: `${created}#${randomUUID()}` }],
      );
    // As the courses table was before: written without an icon and colour.
    await insert('Deleted course', day(1), day(2));
    await insert('Ethics', day(2), null);
    await insert('Statistics', day(3), null);
    await insert('Networks', day(4), null);
    const before = Number((await server.db.query(`select last_value from change_seq`)).rows[0].last_value);

    await server.db.query(await readFile(new URL('./db/migrations/008_course_look.sql', import.meta.url), 'utf8'));

    expect(await looks()).toEqual([
      { name: 'Deleted course', icon: 'book', color: 'yellow' },
      { name: 'Ethics', icon: 'book', color: 'blue' },
      { name: 'Statistics', icon: 'book', color: 'teal' },
      { name: 'Networks', icon: 'book', color: 'green' },
    ]);
    const rows = (await server.db.query<{ field_times: Record<string, string>; seq: string }>('select field_times, seq from courses')).rows;
    for (const row of rows) {
      expect(row.field_times.icon).toMatch(new RegExp(`#${SERVER_ID}$`));
      expect(row.field_times.color).toBe(row.field_times.icon);
      expect(Number(row.seq)).toBeGreaterThan(before);
    }

    // Running it again changes nothing: the server decided once.
    await server.db.query(await readFile(new URL('./db/migrations/008_course_look.sql', import.meta.url), 'utf8'));
    expect((await server.db.query<{ field_times: Record<string, string> }>('select field_times from courses')).rows).toEqual(
      rows.map((r) => ({ field_times: r.field_times })),
    );
  });
});
