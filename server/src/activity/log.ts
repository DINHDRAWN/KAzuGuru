import { randomUUID } from 'node:crypto';
import { stamp } from '@kazuguru/shared';
import { isPool, lockChanges, transaction, type Db, type Tx } from '../db/db.ts';

/** Server events (L2). Only these names, so answers, questions and passwords never appear (L5). */
export type ServerEvent =
  | 'account created'
  | 'logged in'
  | 'wrong password'
  | 'new password set'
  | 'backup finished'
  | 'backup failed'
  | 'restore finished'
  | 'restore failed';

const PROBLEMS: ReadonlySet<ServerEvent> = new Set(['wrong password', 'backup failed', 'restore failed']);
/** Stamps of server entries use this id in place of a device id. */
const SERVER_ID = '00000000-0000-0000-0000-000000000000';
/** Postgres channel that announces new log entries to the running server. */
export const CHANGE_CHANNEL = 'kazuguru_change';
/** L6 */
export const KEEP_DAYS = 90;

export interface LogEntry {
  event: ServerEvent;
  userId: string | null;
  device?: { id: string; name: string } | null;
  detail?: string | null;
}

/** Adds one entry to the activity log. Returns the id of the account it belongs to, for live updates. */
export async function logActivity(db: Db | Tx, entry: LogEntry): Promise<string | null> {
  if (isPool(db)) return transaction(db, (tx) => logActivity(tx, entry));
  await lockChanges(db);
  const now = new Date().toISOString();
  const fields = ['event', 'is_problem', 'detail', 'happened_at', 'created_at'];
  const fieldTimes = Object.fromEntries(fields.map((f) => [f, stamp(now, SERVER_ID)]));
  await db.query(
    `insert into activity (id, user_id, event, is_problem, device_id, device_name, detail, happened_at, created_at, updated_at, field_times)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $8, $8, $9)`,
    [
      randomUUID(),
      entry.userId,
      entry.event,
      PROBLEMS.has(entry.event),
      entry.device?.id ?? null,
      entry.device?.name ?? null,
      entry.detail ?? null,
      now,
      fieldTimes,
    ],
  );
  // Delivered when the transaction commits, also from the command-line tools (see sync/listen.ts).
  await db.query(`select pg_notify('${CHANGE_CHANNEL}', $1)`, [entry.userId ?? '']);
  return entry.userId;
}

/** L6: deletes entries older than 90 days. Devices drop their copies by the same rule. */
export async function purgeActivity(db: Db): Promise<number> {
  const r = await db.query(`delete from activity where happened_at < now() - make_interval(days => $1)`, [KEEP_DAYS]);
  return r.rowCount ?? 0;
}
