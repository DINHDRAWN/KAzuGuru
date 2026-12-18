import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { createAccount, testServer, type TestServer } from '../test/helpers.ts';

/** Milestone 8: the store app logs in with a token and calls the server from its own origin. */
let server: TestServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

const APP = 'https://localhost';

async function appLogin(s: TestServer, account: { login: string; password: string }) {
  return s.app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { origin: APP, 'x-kazuguru-client': 'app' },
    payload: { login: account.login, password: account.password, device: { id: randomUUID(), kind: 'android' } },
  });
}

describe('the store app', () => {
  it('gets a token instead of a cookie, and is let in with it', async () => {
    server = await testServer();
    const account = await createAccount(server.db);
    const login = await appLogin(server, account);
    expect(login.statusCode).toBe(200);
    expect(login.cookies).toHaveLength(0);
    const { token, device } = login.json();
    expect(token).toMatch(/^[\w-]{40,}$/);
    expect(device.name).toBe('android');
    expect(login.headers['access-control-allow-origin']).toBe(APP);

    const session = await server.app.inject({ method: 'GET', url: '/api/session', headers: { origin: APP, authorization: `Bearer ${token}` } });
    expect(session.statusCode).toBe(200);
    expect(session.json().account.login).toBe(account.login);
    expect(session.cookies).toHaveLength(0);

    const wrong = await server.app.inject({ method: 'GET', url: '/api/session', headers: { authorization: 'Bearer not-a-token' } });
    expect(wrong.statusCode).toBe(401);

    // Logging out ends the token.
    await server.app.inject({ method: 'POST', url: '/api/logout', headers: { authorization: `Bearer ${token}` } });
    const after = await server.app.inject({ method: 'GET', url: '/api/session', headers: { authorization: `Bearer ${token}` } });
    expect(after.statusCode).toBe(401);
  });

  it('may call across origins only from the app, without a login for the preflight', async () => {
    server = await testServer();
    const allowed = await server.app.inject({
      method: 'OPTIONS',
      url: '/api/sync/push',
      headers: { origin: APP, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization' },
    });
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers['access-control-allow-origin']).toBe(APP);
    expect(String(allowed.headers['access-control-allow-headers'])).toContain('authorization');
    // No cookies across origins.
    expect(allowed.headers['access-control-allow-credentials']).toBeUndefined();

    const other = await server.app.inject({ method: 'OPTIONS', url: '/api/sync/push', headers: { origin: 'https://evil.example' } });
    expect(other.statusCode).toBe(404);
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('keeps the browser login as it was', async () => {
    server = await testServer();
    const account = await createAccount(server.db);
    const res = await server.app.inject({
      method: 'POST',
      url: '/api/login',
      payload: { login: account.login, password: account.password, device: { id: randomUUID(), kind: 'laptop' } },
    });
    expect(res.json().token).toBeUndefined();
    expect(res.cookies.find((c) => c.name === 'kazuguru_session')).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict' });
  });

  it('never writes the token into the log (rule 5)', async () => {
    server = await testServer();
    const account = await createAccount(server.db);
    const { token } = (await appLogin(server, account)).json();
    await server.app.inject({ method: 'GET', url: '/api/session', headers: { authorization: `Bearer ${token}` } });
    expect(server.logs()).not.toContain(token);
  });
});
