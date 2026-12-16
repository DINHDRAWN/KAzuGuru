import { purgeActivity } from '../activity/log.ts';
import type { Config } from '../config.ts';
import { getState, type Db } from '../db/db.ts';
import type { ChangeHub } from '../sync/hub.ts';
import { LAST_BACKUP_KEY, runBackup } from './backup.ts';

type Log = { info: (o: object, msg: string) => void; warn: (o: object, msg: string) => void };

/** Milliseconds until the next time the clock (server time zone, TZ) shows `hour`:00. */
export function msUntilHour(hour: number, now = new Date()): number {
  const next = new Date(now);
  next.setHours(hour, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

/**
 * Runs the backup every night and deletes old log entries (L6). A backup missed because the mini
 * PC was off runs a minute after it starts again.
 */
export function startSchedule(config: Config, db: Db, hub: ChangeHub, log: Log): () => void {
  const timers: NodeJS.Timeout[] = [];

  const nightly = async () => {
    try {
      const removed = await purgeActivity(db);
      if (removed) log.info({ removed }, 'old activity entries deleted');
      const result = await runBackup(config, db, log);
      log.info({ ok: result.ok }, 'backup ran');
      hub.notify(null);
    } catch (error) {
      log.warn({ error: String(error) }, 'nightly work failed');
    }
  };

  const plan = () => {
    timers.push(
      setTimeout(async () => {
        await nightly();
        plan();
      }, msUntilHour(config.backupHour)),
    );
  };
  plan();

  void (async () => {
    const last = await getState(db, LAST_BACKUP_KEY);
    if (!last || Date.now() - Date.parse(last) > 25 * 60 * 60 * 1000) {
      timers.push(setTimeout(nightly, 60_000));
    } else {
      await purgeActivity(db);
    }
  })().catch((error) => log.warn({ error: String(error) }, 'schedule start failed'));

  return () => timers.forEach(clearTimeout);
}
