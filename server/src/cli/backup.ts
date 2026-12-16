/**
 * Backups by hand on the mini PC:
 *
 *   docker compose exec server npm run backup -- init          create the backup repository, once
 *   docker compose exec server npm run backup -- run           back up now (also runs every night)
 *   docker compose exec server npm run backup -- restore --database NAME [--files] [--snapshot ID]
 *                                                              restore into an empty database
 */
import { parseArgs } from 'node:util';
import { logActivity } from '../activity/log.ts';
import { initRepository, restoreBackup, runBackup } from '../backup/backup.ts';
import { loadConfig } from '../config.ts';
import { createPool, migrate } from '../db/db.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    database: { type: 'string' },
    files: { type: 'boolean', default: false },
    snapshot: { type: 'string' },
  },
});

const config = loadConfig();
const db = createPool(config.databaseUrl);
const log = { warn: (o: object, msg: string) => console.error(msg, o), info: (o: object, msg: string) => console.log(msg, o) };

try {
  await migrate(db);
  switch (positionals[0]) {
    case 'init':
      console.log((await initRepository(config)) === 'created' ? 'Backup repository created.' : 'Backup repository already exists.');
      break;
    case 'run': {
      const result = await runBackup(config, db, log);
      console.log(result.ok ? 'Backup finished.' : `Backup failed: ${result.detail}`);
      if (!result.ok) process.exitCode = 1;
      break;
    }
    case 'restore': {
      if (!values.database) throw new Error('Name the empty database to restore into: --database NAME');
      try {
        await restoreBackup(config, { database: values.database, files: values.files, snapshot: values.snapshot });
        await logActivity(db, { event: 'restore finished', userId: null, detail: values.database });
        console.log(`Restored into database ${values.database}.`);
      } catch (error) {
        await logActivity(db, { event: 'restore failed', userId: null, detail: values.database });
        throw error;
      }
      break;
    }
    default:
      throw new Error('Use: backup init | run | restore --database NAME');
  }
} catch (error) {
  const detail = (error as { stderr?: string }).stderr;
  console.error(error instanceof Error ? error.message : String(error), detail ? `\n${detail.trim()}` : '');
  process.exitCode = 1;
} finally {
  await db.end();
}
