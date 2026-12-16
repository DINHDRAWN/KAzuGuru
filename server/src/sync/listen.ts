import pg from 'pg';
import { CHANGE_CHANNEL } from '../activity/log.ts';
import type { ChangeHub } from './hub.ts';

type Log = { warn: (o: object, msg: string) => void };

/**
 * Passes changes announced in the database to open apps, including those made by the
 * command-line tools (a backup, a new password). Reconnects if the database restarts.
 */
export function listenForChanges(databaseUrl: string, hub: ChangeHub, log: Log): () => Promise<void> {
  let client: pg.Client | null = null;
  let stopped = false;

  const connect = async () => {
    if (stopped) return;
    const c = new pg.Client({ connectionString: databaseUrl });
    c.on('notification', (message) => hub.notify(message.payload ? message.payload : null));
    c.on('error', (error) => {
      log.warn({ error: error.message }, 'change listener lost the database');
      client = null;
      setTimeout(connect, 5000);
    });
    try {
      await c.connect();
      await c.query(`listen ${CHANGE_CHANNEL}`);
      client = c;
    } catch (error) {
      log.warn({ error: String(error) }, 'change listener could not connect');
      setTimeout(connect, 5000);
    }
  };
  void connect();

  return async () => {
    stopped = true;
    await client?.end().catch(() => {});
  };
}
