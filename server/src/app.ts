import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest, type FastifyServerOptions } from 'fastify';
import type { DeviceKind, SessionInfo } from '@kazuguru/shared';
import { deleteAccountRequestSchema, loginRequestSchema, pushRequestSchema, setupRequestSchema } from '@kazuguru/shared/schemas';
import { logActivity } from './activity/log.ts';
import { Ai, createProvider } from './ai/ai.ts';
import type { AiProvider } from './ai/provider.ts';
import { afterPush } from './materials/hooks.ts';
import { materialRoutes } from './materials/routes.ts';
import { photoRoutes } from './exercises/routes.ts';
import { removeAccountFiles } from './materials/storage.ts';
import { Worker } from './materials/worker.ts';
import { DUMMY_HASH, hashPassword, verifyPassword } from './auth/password.ts';
import { COOKIE_MAX_AGE_SECONDS, deviceName, hashToken, newSessionToken, SESSION_COOKIE } from './auth/session.ts';
import type { Config } from './config.ts';
import { lockChanges, transaction, type Db, type Tx } from './db/db.ts';
import { ChangeHub } from './sync/hub.ts';
import { applyPush, pullChanges, type Session } from './sync/sync.ts';

declare module 'fastify' {
  interface FastifyRequest {
    session: Session | null;
  }
}

/** Routes anyone may call. Every other /api route needs a login, even inside the private network. */
const PUBLIC = new Set(['/api/health', '/api/login', '/api/setup']);

/**
 * Log lines carry only the method, the path without its query, the status and the time taken:
 * never bodies, so answers, questions, file contents and passwords never reach the logs (rule 5).
 */
export const LOGGER: FastifyServerOptions['logger'] = {
  level: process.env.LOG_LEVEL ?? 'info',
  redact: { paths: ['req.headers', 'res.headers'], remove: true },
  serializers: {
    req: (req) => ({ method: req.method, path: String(req.url).split('?')[0] }),
    res: (res) => ({ status: res.statusCode }),
    err: (err) => ({ type: err.name, code: (err as { code?: string }).code, message: err.message, stack: err.stack ?? '' }),
  },
};

export interface ServerParts {
  app: FastifyInstance;
  hub: ChangeHub;
  ai: Ai;
  /** Runs server jobs; started by main.ts, driven by hand in tests. */
  worker: Worker;
}

export interface BuildOptions {
  /** The AI provider; by default from the configuration (none without an API key). */
  provider?: AiProvider | null;
}

export async function buildApp(
  config: Config,
  db: Db,
  logger: FastifyServerOptions['logger'] = LOGGER,
  options: BuildOptions = {},
): Promise<ServerParts> {
  const app = Fastify({ logger, trustProxy: true, bodyLimit: 5 * 1024 * 1024 });
  const hub = new ChangeHub();
  const provider = options.provider === undefined ? createProvider(config.ai) : options.provider;
  const ai = new Ai(db, provider, config.ai, (userId) => hub.notify(userId));
  const worker = new Worker({ config, db, ai, notify: (userId) => hub.notify(userId) }, app.log);
  app.addHook('onClose', async () => worker.stop());
  app.addHook('onClose', async () => hub.close());
  await app.register(fastifyCookie);
  app.decorateRequest('session', null);

  const cookieOptions = {
    path: '/api',
    httpOnly: true,
    secure: true,
    sameSite: 'strict' as const,
    maxAge: COOKIE_MAX_AGE_SECONDS,
  };
  const setSessionCookie = (reply: FastifyReply, token: string) => reply.setCookie(SESSION_COOKIE, token, cookieOptions);
  const clearSessionCookie = (reply: FastifyReply) => reply.clearCookie(SESSION_COOKIE, { path: '/api' });

  app.setErrorHandler((error, req, reply) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) req.log.error({ err: error }, 'request failed');
    reply.code(status).send({ error: status >= 500 ? 'server error' : 'bad request' });
  });

  /**
   * Milestone 8: the store apps call the server from their own origin. Only those origins may, and
   * without cookies: the app sends its session token in the Authorization header.
   */
  const corsHeaders = (origin: string | undefined): Record<string, string> =>
    origin && config.appOrigins.includes(origin)
      ? {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
          'access-control-allow-headers': 'authorization, content-type, upload-offset, x-kazuguru-client',
          'access-control-max-age': '600',
          vary: 'Origin',
        }
      : {};

  app.addHook('onRequest', async (req, reply) => {
    const cors = corsHeaders(req.headers.origin);
    if (Object.keys(cors).length) reply.headers(cors);
    // A preflight asks only whether the app may call; it needs no login.
    if (req.method === 'OPTIONS' && req.url.startsWith('/api/')) return reply.code(Object.keys(cors).length ? 204 : 404).send();
  });

  /** The session token: from the app's Authorization header, or from the browser's cookie. */
  const tokenOf = (req: FastifyRequest): { token: string | undefined; fromApp: boolean } => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) return { token: header.slice(7).trim(), fromApp: true };
    return { token: req.cookies[SESSION_COOKIE], fromApp: false };
  };
  /** The store app asks for its token in the answer to login, instead of a cookie. */
  const isApp = (req: FastifyRequest) => req.headers['x-kazuguru-client'] === 'app';

  // The login is checked on every request (SPEC, Security).
  app.addHook('onRequest', async (req, reply) => {
    const path = req.url.split('?')[0]!;
    if (!path.startsWith('/api/') || PUBLIC.has(path)) return;
    const { token, fromApp } = tokenOf(req);
    const found = token
      ? await db.query<{ device_id: string; device_name: string; last_seen_at: string | null; user_id: string; login: string }>(
          `select d.id as device_id, d.name as device_name, d.last_seen_at, a.id as user_id, a.login
             from devices d join accounts a on a.id = d.user_id
            where d.session_hash = $1 and d.deleted_at is null and a.deleted_at is null`,
          [hashToken(token, config.sessionSecret)],
        )
      : null;
    const row = found?.rows[0];
    if (!row || !token) {
      if (!fromApp) clearSessionCookie(reply);
      return reply.code(401).send({ error: 'login required' });
    }
    req.session = { userId: row.user_id, login: row.login, deviceId: row.device_id, deviceName: row.device_name };
    if (!row.last_seen_at || Date.now() - Date.parse(row.last_seen_at) > 60_000) {
      await db.query('update devices set last_seen_at = now() where id = $1', [row.device_id]);
    }
    if (!fromApp) setSessionCookie(reply, token);
  });

  // Called every few seconds by Docker; not worth a log line.
  app.get('/api/health', { logLevel: 'silent' }, async () => ({ ok: true }));

  /**
   * Registers a device with the account, gives it a session if `token` is set, and logs the event.
   * Returns the device's name.
   */
  async function recordDevice(
    tx: Tx,
    accountId: string,
    device: { id: string; kind: DeviceKind },
    token: string | null,
    event: 'logged in' | 'wrong password',
  ): Promise<string> {
    const existing = await tx.query<{ name: string; user_id: string }>('select name, user_id from devices where id = $1', [device.id]);
    const keep = existing.rows[0]?.user_id === accountId ? existing.rows[0].name : null;
    const name = keep ?? (await deviceName(tx, accountId, device.kind, device.id));
    await tx.query(
      `insert into devices (id, user_id, name, kind, session_hash, session_created_at, last_seen_at)
       values ($1, $2, $3, $4, $5, case when $5::text is null then null else now() end, now())
       on conflict (id) do update set user_id = excluded.user_id, name = excluded.name, kind = excluded.kind,
         session_hash = coalesce(excluded.session_hash, devices.session_hash),
         session_created_at = coalesce(excluded.session_created_at, devices.session_created_at),
         last_seen_at = now(), updated_at = now(), deleted_at = null`,
      [device.id, accountId, name, device.kind, token ? hashToken(token, config.sessionSecret) : null],
    );
    await logActivity(tx, { event, userId: accountId, device: { id: device.id, name } });
    return name;
  }

  /** G1: one screen, login name and password. No limit on tries (G4); every wrong try is logged (L2). */
  app.post('/api/login', async (req, reply) => {
    const parsed = loginRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'bad request' });
    const { login, password, device } = parsed.data;

    const accountRow = await db.query<{ id: string; login: string; password_hash: string }>(
      'select id, login, password_hash from accounts where lower(login) = lower($1) and deleted_at is null',
      [login],
    );
    const account = accountRow.rows[0];
    const valid = await verifyPassword(password, account?.password_hash ?? DUMMY_HASH);

    if (!account) {
      await logActivity(db, { event: 'wrong password', userId: null, device: { id: device.id, name: device.kind } });
      hub.notify(null);
      return reply.code(401).send({ error: 'wrong login or password' });
    }

    const token = valid ? newSessionToken() : null;
    const name = await transaction(db, (tx) => recordDevice(tx, account.id, device, token, valid ? 'logged in' : 'wrong password'));
    hub.notify(account.id);
    if (!token) return reply.code(401).send({ error: 'wrong login or password' });

    const info: SessionInfo = { account: { id: account.id, login: account.login }, device: { id: device.id, name } };
    if (isApp(req)) return { ...info, token };
    setSessionCookie(reply, token);
    return info;
  });

  /** G1: whether the account still has to be created; then the login screen offers it. */
  app.get('/api/setup', async () => {
    const r = await db.query('select 1 from accounts where deleted_at is null limit 1');
    return { accountExists: (r.rowCount ?? 0) > 0 };
  });

  /**
   * G1: creates the single account, only while none exists. Afterwards the account is changed
   * only with the command on the mini PC.
   */
  app.post('/api/setup', async (req, reply) => {
    const parsed = setupRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'bad request' });
    const { login, password, device } = parsed.data;
    const hash = await hashPassword(password);
    const token = newSessionToken();
    const created = await transaction(db, async (tx) => {
      // Two devices trying at the same moment: only the first one creates the account.
      await tx.query('select pg_advisory_xact_lock(2)');
      const exists = await tx.query('select 1 from accounts where deleted_at is null limit 1');
      if (exists.rowCount) return null;
      const id = randomUUID();
      await tx.query('insert into accounts (id, login, password_hash, password_set_at) values ($1, $2, $3, now())', [id, login, hash]);
      await logActivity(tx, { event: 'account created', userId: id, device: { id: device.id, name: device.kind } });
      const name = await recordDevice(tx, id, device, token, 'logged in');
      return { id, name };
    });
    if (!created) return reply.code(409).send({ error: 'account exists' });
    hub.notify(created.id);
    const info: SessionInfo = { account: { id: created.id, login }, device: { id: device.id, name: created.name } };
    if (isApp(req)) return { ...info, token };
    setSessionCookie(reply, token);
    return info;
  });

  app.get('/api/session', async (req) => {
    const s = req.session!;
    const info: SessionInfo = { account: { id: s.userId, login: s.login }, device: { id: s.deviceId, name: s.deviceName } };
    return info;
  });

  app.post('/api/logout', async (req, reply) => {
    await db.query('update devices set session_hash = null where id = $1', [req.session!.deviceId]);
    clearSessionCookie(reply);
    return { ok: true };
  });

  /** Sync rules 2, 4–6: store a device's changes; it removes them from its outbox once confirmed. */
  app.post('/api/sync/push', async (req, reply) => {
    const parsed = pushRequestSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'bad request' });
    const session = req.session!;
    const result = await transaction(db, async (tx) => {
      await lockChanges(tx);
      return applyPush(tx, session, parsed.data);
    });
    if (result.rejected.length) req.log.warn({ rejected: result.rejected.length }, 'changes refused');
    await afterPush({ config, db, ai, nudge: () => worker.nudge() }, session, result.applied);
    hub.notify(session.userId);
    return { confirmed: result.confirmed, rejected: result.rejected };
  });

  /** Sync rule 3: everything that changed after the device's last fetch. */
  app.get<{ Querystring: { after?: string } }>('/api/sync/pull', async (req, reply) => {
    const after = Number(req.query.after ?? 0);
    if (!Number.isSafeInteger(after) || after < 0) return reply.code(400).send({ error: 'bad request' });
    // This month's AI spending record exists before the device asks for changes.
    await ai.refreshBudget(req.session!.userId);
    return pullChanges(db, req.session!.userId, after);
  });

  /** Open apps listen here and fetch as soon as something changed elsewhere. */
  app.get('/api/events', (req, reply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      ...corsHeaders(req.headers.origin),
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.write(': connected\n\n');
    hub.add(req.session!.userId, res);
  });

  /** SPEC, Privacy: delete the account and all its data. The login name must be typed to confirm. */
  app.post('/api/account/delete', async (req, reply) => {
    const parsed = deleteAccountRequestSchema.safeParse(req.body);
    const session = req.session!;
    if (!parsed.success || parsed.data.login.trim().toLowerCase() !== session.login.toLowerCase()) {
      return reply.code(400).send({ error: 'login does not match' });
    }
    await transaction(db, async (tx) => {
      await lockChanges(tx);
      await tx.query('delete from accounts where id = $1', [session.userId]);
    });
    await removeAccountFiles(config.filesDir, session.userId);
    req.log.info({}, 'account deleted');
    clearSessionCookie(reply);
    return { ok: true };
  });

  materialRoutes(app, config, db, { nudge: () => worker.nudge(), notify: (userId) => hub.notify(userId) });
  photoRoutes(app, config, db, { nudge: () => worker.nudge() });

  app.all('/api/*', async (_req, reply) => reply.code(404).send({ error: 'not found' }));

  // The app itself, from the same address (SPEC, Running it on the mini PC).
  if (existsSync(config.appDist)) {
    await app.register(fastifyStatic, {
      root: config.appDist,
      wildcard: true,
      setHeaders: (reply, filePath) => {
        reply.header(
          'cache-control',
          /[\\/]assets[\\/]/.test(filePath) ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.method !== 'GET' || req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not found' });
      reply.header('cache-control', 'no-cache');
      return reply.sendFile('index.html');
    });
  }

  return { app, hub, ai, worker };
}
