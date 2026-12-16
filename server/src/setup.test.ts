import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testServer, type TestServer } from '../test/helpers.ts';

let server: TestServer;
beforeEach(async () => {
  server = await testServer();
});
afterEach(async () => server.close());

const setup = (login: string, password: string, kind = 'laptop') =>
  server.app.inject({
    method: 'POST',
    url: '/api/setup',
    payload: { login, password, device: { id: randomUUID(), kind } },
  });

describe('G1: creating the single account from the login screen', () => {
  it('says whether the account still has to be created', async () => {
    expect((await server.app.inject({ method: 'GET', url: '/api/setup' })).json()).toEqual({ accountExists: false });
    await setup('kim', 'long enough password');
    expect((await server.app.inject({ method: 'GET', url: '/api/setup' })).json()).toEqual({ accountExists: true });
  });

  it('creates the account once and logs the device in', async () => {
    const res = await setup('kim', 'long enough password');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ account: { login: 'kim' }, device: { name: 'laptop' } });
    expect(String(res.headers['set-cookie'])).toMatch(/kazuguru_session=.*HttpOnly/);
    const cookie = res.cookies.find((c) => c.name === 'kazuguru_session')!;
    const session = await server.app.inject({ method: 'GET', url: '/api/session', headers: { cookie: `kazuguru_session=${cookie.value}` } });
    expect(session.statusCode).toBe(200);
    const events = (await server.db.query('select event from activity order by happened_at, seq')).rows.map((r) => r.event);
    expect(events).toEqual(['account created', 'logged in']);
  });

  it('refuses once the account exists, so nobody else can create one', async () => {
    await setup('kim', 'long enough password');
    const second = await setup('mallory', 'another long password');
    expect(second.statusCode).toBe(409);
    expect(second.headers['set-cookie']).toBeUndefined();
    expect(Number((await server.db.query('select count(*) from accounts')).rows[0].count)).toBe(1);
  });

  it('creates only one account when two devices try at the same moment', async () => {
    const results = await Promise.all([setup('kim', 'long enough password'), setup('sam', 'long enough password', 'iphone')]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(Number((await server.db.query('select count(*) from accounts')).rows[0].count)).toBe(1);
  });

  it('refuses a password shorter than 8 characters', async () => {
    expect((await setup('kim', 'short')).statusCode).toBe(400);
    expect(Number((await server.db.query('select count(*) from accounts')).rows[0].count)).toBe(0);
  });
});
