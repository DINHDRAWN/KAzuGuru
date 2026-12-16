import { createHmac, randomBytes } from 'node:crypto';
import type { DeviceKind } from '@kazuguru/shared';
import type { Db, Tx } from '../db/db.ts';

export const SESSION_COOKIE = 'kazuguru_session';

/**
 * The login does not expire (G2). Browsers keep a cookie for at most 400 days, so it is renewed
 * with every request: it only ends after 400 days without using the app.
 */
export const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Tokens are stored only as keyed hashes, so the database alone cannot log anyone in. */
export function hashToken(token: string, secret: string): string {
  return createHmac('sha256', secret).update(token).digest('base64url');
}

/**
 * The automatic name of a device (L4): its kind, and a number if another device of the same kind
 * already has that name, for example "laptop 2".
 */
export async function deviceName(db: Db | Tx, userId: string, kind: DeviceKind, deviceId: string): Promise<string> {
  const r = await db.query<{ name: string }>('select name from devices where user_id = $1 and id <> $2', [userId, deviceId]);
  const taken = new Set(r.rows.map((row) => row.name));
  if (!taken.has(kind)) return kind;
  for (let n = 2; ; n++) if (!taken.has(`${kind} ${n}`)) return `${kind} ${n}`;
}
