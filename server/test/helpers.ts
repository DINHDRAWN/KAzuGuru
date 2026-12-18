import { randomUUID } from 'node:crypto';
import type { SyncedTable } from '@kazuguru/shared';
import { Writable } from 'node:stream';
import pg from 'pg';
import { FakeProvider } from '../src/ai/fake.ts';
import type { AiProvider } from '../src/ai/provider.ts';
import { buildApp, LOGGER, type ServerParts } from '../src/app.ts';
import { hashPassword } from '../src/auth/password.ts';
import type { Config } from '../src/config.ts';
import { createPool, migrate, type Db } from '../src/db/db.ts';
import { ADMIN_URL, TEST_ENV } from './stack.ts';

export interface TestServer extends ServerParts {
  db: Db;
  url: string;
  config: Config;
  /** Everything the server logged. */
  logs: () => string;
  close: () => Promise<void>;
}

export interface TestServerOptions {
  filesDir?: string;
  limitEur?: number;
  /** Default: the fake AI. */
  provider?: AiProvider | null;
}

/** A server on its own new, empty database. */
export async function testServer(options: TestServerOptions = {}): Promise<TestServer> {
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  const url = ADMIN_URL.replace(/\/kazuguru$/, `/${name}`);
  const db = createPool(url);
  await migrate(db);
  const config: Config = {
    port: 0,
    host: '127.0.0.1',
    databaseUrl: url,
    sessionSecret: TEST_ENV.sessionSecret,
    appDist: '/does-not-exist',
    backupRepository: null,
    backupPassword: null,
    backupHour: 3,
    filesDir: options.filesDir ?? '/does-not-exist',
    appOrigins: ['https://localhost', 'capacitor://localhost'],
    ai: {
      provider: 'fake',
      apiKey: null,
      modelLabels: 'claude-haiku-5-5',
      modelMain: 'claude-opus-5-5',
      monthlyLimitEur: options.limitEur ?? 10,
      usdToEur: 1,
    },
  };
  let logText = '';
  const stream = new Writable({
    write(chunk, _enc, done) {
      logText += chunk;
      done();
    },
  });
  const provider = options.provider === undefined ? new FakeProvider() : options.provider;
  const parts = await buildApp(config, db, { ...(LOGGER as object), level: 'debug', stream }, { provider });
  return {
    ...parts,
    db,
    url,
    config,
    logs: () => logText,
    close: async () => {
      await parts.app.close();
      await db.end();
      const a = new pg.Client({ connectionString: ADMIN_URL });
      await a.connect();
      await a.query(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
}

export async function createAccount(db: Db, login = 'kim', password = 'correct horse battery') {
  const id = randomUUID();
  await db.query('insert into accounts (id, login, password_hash, password_set_at) values ($1, $2, $3, now())', [
    id,
    login,
    await hashPassword(password),
  ]);
  return { id, login, password };
}

export interface Device {
  id: string;
  kind: 'iphone' | 'ipad' | 'android' | 'laptop';
  cookie: string;
}

/** Logs a device in and returns its session cookie. */
export async function loginDevice(
  server: TestServer,
  kind: Device['kind'],
  credentials: { login: string; password: string },
  id: string = randomUUID(),
): Promise<Device> {
  const res = await server.app.inject({
    method: 'POST',
    url: '/api/login',
    payload: { ...credentials, device: { id, kind } },
  });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode}`);
  const cookie = res.cookies.find((c) => c.name === 'kazuguru_session');
  return { id, kind, cookie: `kazuguru_session=${cookie!.value}` };
}

export function changeOf(
  table: SyncedTable,
  recordId: string,
  op: 'create' | 'update',
  fields: Record<string, unknown>,
  changedAt = new Date().toISOString(),
) {
  return { change_id: randomUUID(), table, record_id: recordId, op, fields, changed_at: changedAt };
}

export async function push(server: TestServer, device: Device, entries: ReturnType<typeof changeOf>[]) {
  const res = await server.app.inject({ method: 'POST', url: '/api/sync/push', headers: { cookie: device.cookie }, payload: { entries } });
  return { status: res.statusCode, body: res.json() };
}

export async function pull(server: TestServer, device: Device, after = '0') {
  const res = await server.app.inject({ method: 'GET', url: `/api/sync/pull?after=${after}`, headers: { cookie: device.cookie } });
  return { status: res.statusCode, body: res.json() };
}
