import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { purgeActivity } from './activity/log.ts';
import {
  changeOf,
  createAccount,
  loginDevice,
  pull,
  push,
  testServer,
  type TestServer,
} from '../test/helpers.ts';
import { TEST_ENV } from '../test/stack.ts';

let server: TestServer;
let account: Awaited<ReturnType<typeof createAccount>>;

beforeEach(async () => {
  server = await testServer();
  account = await createAccount(server.db);
});
afterEach(async () => server.close());

const course = (name: string, extra: Record<string, unknown> = {}) => ({
  created_at: new Date().toISOString(),
  name,
  language: 'material',
  exam_date: null,
  archived: false,
  ...extra,
});

async function activity() {
  return (
    await server.db.query<{ event: string; device_name: string | null; detail: string | null; is_problem: boolean }>(
      'select event, device_name, detail, is_problem from activity order by happened_at, seq',
    )
  ).rows;
}

describe('G1, G4: login', () => {
  it('logs in with login name and password, and sets a lasting, private cookie', async () => {
    const res = await server.app.inject({
      method: 'POST',
      url: '/api/login',
      payload: { login: 'KIM', password: account.password, device: { id: randomUUID(), kind: 'laptop' } },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ account: { login: 'kim' }, device: { name: 'laptop' } });
    const header = String(res.headers['set-cookie']);
    expect(header).toMatch(/kazuguru_session=/);
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/Secure/);
    expect(header).toMatch(/SameSite=Strict/);
    expect(header).toMatch(/Path=\/api/);
    expect(header).toMatch(/Max-Age=34560000/);
    expect(await activity()).toEqual([{ event: 'logged in', device_name: 'laptop', detail: null, is_problem: false }]);
  });

  it('refuses a wrong password or login name, every time, and logs each try as a problem (L2)', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await server.app.inject({
        method: 'POST',
        url: '/api/login',
        payload: { login: 'kim', password: 'wrong', device: { id: randomUUID(), kind: 'iphone' } },
      });
      expect(res.statusCode).toBe(401);
    }
    const unknown = await server.app.inject({
      method: 'POST',
      url: '/api/login',
      payload: { login: 'nobody', password: 'x', device: { id: randomUUID(), kind: 'android' } },
    });
    expect(unknown.statusCode).toBe(401);
    const log = await activity();
    expect(log).toHaveLength(6);
    expect(log.every((e) => e.event === 'wrong password' && e.is_problem)).toBe(true);
    // G4: no limit on tries
    const right = await loginDevice(server, 'iphone', account);
    expect(right.cookie).toBeTruthy();
  });

  it('names devices by their kind (L4)', async () => {
    await loginDevice(server, 'laptop', account);
    const second = await loginDevice(server, 'laptop', account);
    const phone = await loginDevice(server, 'iphone', account);
    const again = await loginDevice(server, 'laptop', account, second.id);
    const names = (await server.db.query('select id, name from devices order by name')).rows;
    expect(names.map((d) => d.name)).toEqual(['iphone', 'laptop', 'laptop 2']);
    expect(names.find((d) => d.id === again.id)?.name).toBe('laptop 2');
    expect(phone.id).toBeTruthy();
  });

  it('checks the login on every request', async () => {
    for (const [method, url] of [
      ['GET', '/api/session'],
      ['GET', '/api/sync/pull?after=0'],
      ['POST', '/api/sync/push'],
      ['GET', '/api/events'],
      ['POST', '/api/logout'],
      ['POST', '/api/account/delete'],
    ] as const) {
      const res = await server.app.inject({ method, url, payload: method === 'POST' ? {} : undefined });
      expect(res.statusCode, url).toBe(401);
      const forged = await server.app.inject({ method, url, headers: { cookie: 'kazuguru_session=made-up' } });
      expect(forged.statusCode, url).toBe(401);
    }
    const health = await server.app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
  });

  it('stores only a keyed hash of the session token', async () => {
    const device = await loginDevice(server, 'laptop', account);
    const token = device.cookie.split('=')[1]!;
    const stored = (await server.db.query('select session_hash from devices')).rows[0].session_hash;
    expect(stored).not.toBe(token);
    expect(stored).not.toContain(token);
  });
});

describe('G2, G3: a new password logs out every device', () => {
  it('via the command on the mini PC', async () => {
    const laptop = await loginDevice(server, 'laptop', account);
    expect((await pull(server, laptop)).status).toBe(200);

    const output = await new Promise<string>((resolve, reject) => {
      const child = execFile(
        process.execPath,
        ['server/src/cli/account.ts', '--login', 'kim', '--password-stdin'],
        { env: { ...process.env, DATABASE_URL: server.url, SESSION_SECRET: TEST_ENV.sessionSecret } },
        (error, stdout, stderr) => (error ? reject(new Error(stderr || error.message)) : resolve(stdout)),
      );
      child.stdin!.end('a brand new password\n');
    });
    expect(output).toMatch(/New password set/);

    expect((await pull(server, laptop)).status).toBe(401);
    await expect(loginDevice(server, 'laptop', account)).rejects.toThrow();
    const again = await loginDevice(server, 'laptop', { login: 'kim', password: 'a brand new password' }, laptop.id);
    expect((await pull(server, again)).status).toBe(200);
    expect((await activity()).map((e) => e.event)).toContain('new password set');
  });
});

describe('sync rules', () => {
  it('stores a new course once, however often it is sent (rules 1, 6)', async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const laptop = await loginDevice(server, 'laptop', account);
    const id = randomUUID();
    const entry = changeOf('courses', id, 'create', course('Networks'));
    for (let i = 0; i < 3; i++) {
      const res = await push(server, phone, [entry]);
      expect(res.body.confirmed).toEqual([entry.change_id]);
    }
    const { body } = await pull(server, laptop);
    const courses = body.records.filter((r: { table: string }) => r.table === 'courses');
    expect(courses).toHaveLength(1);
    expect(courses[0].record).toMatchObject({ id, name: 'Networks', user_id: account.id, exam_date: null });
    expect(Number((await server.db.query('select count(*) from courses')).rows[0].count)).toBe(1);
  });

  it('lets the newest edit of the same name win, whichever arrives last (rule 5)', async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const laptop = await loginDevice(server, 'laptop', account);
    const id = randomUUID();
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    await push(server, laptop, [changeOf('courses', id, 'create', course('Networks'), hoursAgo(4))]);

    // The phone edits offline 3 hours ago, the laptop online 2 hours ago; the phone's change arrives last.
    await push(server, laptop, [changeOf('courses', id, 'update', { name: 'Rechnernetze' }, hoursAgo(2))]);
    await push(server, phone, [changeOf('courses', id, 'update', { name: 'Netze', archived: true }, hoursAgo(3))]);
    let row = (await server.db.query('select name, archived from courses where id = $1', [id])).rows[0];
    expect(row).toEqual({ name: 'Rechnernetze', archived: true });

    // Now the phone's edit is the newest.
    await push(server, phone, [changeOf('courses', id, 'update', { name: 'Netze' }, hoursAgo(1))]);
    row = (await server.db.query('select name from courses where id = $1', [id])).rows[0];
    expect(row.name).toBe('Netze');
  });

  it('does not let a device clock in the future win every later change', async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const laptop = await loginDevice(server, 'laptop', account);
    const id = randomUUID();
    await push(server, laptop, [changeOf('courses', id, 'create', course('Networks'))]);
    const nextYear = new Date(Date.now() + 365 * 86_400_000).toISOString();
    await push(server, phone, [changeOf('courses', id, 'update', { name: 'From the future' }, nextYear)]);
    await new Promise((r) => setTimeout(r, 5));
    await push(server, laptop, [changeOf('courses', id, 'update', { name: 'Now' }, new Date(Date.now() + 1000).toISOString())]);
    const row = (await server.db.query('select name from courses where id = $1', [id])).rows[0];
    expect(row.name).toBe('Now');
  });

  it('pages through changes in order and continues after the cursor', async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const ids = Array.from({ length: 5 }, () => randomUUID());
    await push(server, phone, ids.map((id, i) => changeOf('courses', id, 'create', course(`Course ${i}`))));
    const first = await pull(server, phone);
    const courseIds = first.body.records.filter((r: { table: string }) => r.table === 'courses').map((r: { record: { id: string } }) => r.record.id);
    expect(courseIds).toEqual(ids);
    const next = await pull(server, phone, first.body.cursor);
    expect(next.body.records).toEqual([]);
    expect(next.body.cursor).toBe(first.body.cursor);
  });

  it('refuses invalid changes without blocking the others', async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const good = changeOf('courses', randomUUID(), 'create', course('Fine'));
    const bad = changeOf('courses', randomUUID(), 'create', { ...course('x'), user_id: randomUUID() });
    const missing = changeOf('topics', randomUUID(), 'create', { name: 'No course' });
    const res = await push(server, phone, [bad, good, missing]);
    expect(res.body.confirmed).toEqual([good.change_id]);
    expect(res.body.rejected.map((r: { change_id: string }) => r.change_id)).toEqual([bad.change_id, missing.change_id]);
  });

  it("does not let one account change another account's records", async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const id = randomUUID();
    await push(server, phone, [changeOf('courses', id, 'create', course('Mine'))]);
    const other = await createAccount(server.db, 'someone', 'another password');
    const stranger = await loginDevice(server, 'laptop', other);
    const res = await push(server, stranger, [changeOf('courses', id, 'update', { name: 'Taken' })]);
    expect(res.body.rejected).toHaveLength(1);
    expect((await pull(server, stranger)).body.records.filter((r: { table: string }) => r.table === 'courses')).toEqual([]);
  });
});

describe('activity log', () => {
  it('stores device events with the device name, and only known events (L1, L3, L5)', async () => {
    const phone = await loginDevice(server, 'iphone', account);
    const at = new Date().toISOString();
    const failed = changeOf('activity', randomUUID(), 'create', {
      created_at: at,
      event: 'sync failed',
      is_problem: false,
      detail: 'server not reachable',
      happened_at: at,
    });
    const secret = changeOf('activity', randomUUID(), 'create', {
      created_at: at,
      event: 'question asked',
      is_problem: false,
      detail: 'my private question',
      happened_at: at,
    });
    const res = await push(server, phone, [failed, secret]);
    expect(res.body.confirmed).toEqual([failed.change_id]);
    const log = await activity();
    expect(log.at(-1)).toEqual({ event: 'sync failed', device_name: 'iphone', detail: 'server not reachable', is_problem: true });
    expect(JSON.stringify(log)).not.toContain('my private question');

    const laptop = await loginDevice(server, 'laptop', account);
    const pulled = (await pull(server, laptop)).body.records.filter((r: { table: string }) => r.table === 'activity');
    expect(pulled.map((r: { record: { event: string } }) => r.record.event)).toEqual(['logged in', 'sync failed', 'logged in']);
  });

  it('deletes entries after 90 days (L6)', async () => {
    await loginDevice(server, 'laptop', account);
    await server.db.query(`update activity set happened_at = now() - interval '91 days'`);
    await loginDevice(server, 'laptop', account);
    expect(await purgeActivity(server.db)).toBe(1);
    expect(await activity()).toHaveLength(1);
  });
});

describe('rule 5: nothing private in the server log', () => {
  it('never logs passwords, course names, cookies or request bodies', async () => {
    await server.app.inject({
      method: 'POST',
      url: '/api/login',
      payload: { login: 'kim', password: 'wrong-but-secret-123', device: { id: randomUUID(), kind: 'laptop' } },
    });
    const laptop = await loginDevice(server, 'laptop', account);
    await push(server, laptop, [changeOf('courses', randomUUID(), 'create', course('Very Private Course Name'))]);
    await pull(server, laptop);
    const logs = server.logs();
    expect(logs).toContain('/api/sync/push');
    for (const secret of ['wrong-but-secret-123', account.password, 'Very Private Course Name', laptop.cookie.split('=')[1]!, TEST_ENV.sessionSecret]) {
      expect(logs).not.toContain(secret);
    }
  });
});

describe('account', () => {
  it('logs out a device', async () => {
    const laptop = await loginDevice(server, 'laptop', account);
    const res = await server.app.inject({ method: 'POST', url: '/api/logout', headers: { cookie: laptop.cookie }, payload: {} });
    expect(res.statusCode).toBe(200);
    expect((await pull(server, laptop)).status).toBe(401);
  });

  it('deletes the account and all its data, only with the login name typed', async () => {
    const laptop = await loginDevice(server, 'laptop', account);
    await push(server, laptop, [changeOf('courses', randomUUID(), 'create', course('Ethics'))]);
    const wrong = await server.app.inject({
      method: 'POST',
      url: '/api/account/delete',
      headers: { cookie: laptop.cookie },
      payload: { login: 'someone else' },
    });
    expect(wrong.statusCode).toBe(400);
    const right = await server.app.inject({
      method: 'POST',
      url: '/api/account/delete',
      headers: { cookie: laptop.cookie },
      payload: { login: 'Kim' },
    });
    expect(right.statusCode).toBe(200);
    for (const table of ['accounts', 'devices', 'courses', 'activity']) {
      expect(Number((await server.db.query(`select count(*) from ${table}`)).rows[0].count), table).toBe(0);
    }
    expect((await pull(server, laptop)).status).toBe(401);
  });
});
