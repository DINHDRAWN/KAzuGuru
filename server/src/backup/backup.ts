import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { logActivity } from '../activity/log.ts';
import type { Config } from '../config.ts';
import { setState, type Db } from '../db/db.ts';

/**
 * Nightly backup with restic (SPEC, Architecture): a dump of the database and the files folder,
 * encrypted, in the backup repository. The result always goes to the activity log (L2).
 */

export const LAST_BACKUP_KEY = 'last_backup_attempt';
const STAGING = '/tmp/kazuguru-backup';
/** Waits briefly for a repository lock, for example while someone checks the backup by hand. */
const WAIT_FOR_LOCK = ['--retry-lock', '2m'];
const DUMP_NAME = 'database.dump';

class CommandError extends Error {
  readonly command: string;
  readonly stderr: string;
  readonly missing: boolean;

  constructor(command: string, stderr: string, missing = false) {
    super(`${command} failed`);
    this.command = command;
    this.stderr = stderr;
    this.missing = missing;
  }
}

/** Runs a program without a shell. Only its error output is kept, for the reason of a failure. */
function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-4000)));
    child.on('error', (error: NodeJS.ErrnoException) =>
      reject(new CommandError(command, error.message, error.code === 'ENOENT')),
    );
    child.on('close', (code) => (code === 0 ? resolve() : reject(new CommandError(command, stderr))));
  });
}

/** Connection settings for pg_dump and pg_restore, with the password in the environment, not the arguments. */
function postgresEnv(databaseUrl: string): NodeJS.ProcessEnv {
  const url = new URL(databaseUrl);
  return {
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: url.pathname.slice(1),
  };
}

function resticEnv(config: Config): NodeJS.ProcessEnv {
  if (!config.backupRepository || !config.backupPassword) throw new CommandError('restic', 'not configured');
  return { RESTIC_REPOSITORY: config.backupRepository, RESTIC_PASSWORD: config.backupPassword };
}

/** A short reason for the activity log, without paths or other details. */
export function reasonFor(error: unknown): string {
  if (!(error instanceof CommandError)) return 'unexpected error, see server log';
  const text = error.stderr.toLowerCase();
  if (error.missing) return `${error.command} is not installed`;
  if (text === 'not configured') return 'backup location not set';
  if (error.command.startsWith('pg_')) return 'database could not be read';
  if (/wrong password|no key found/.test(text)) return 'wrong backup password';
  if (/no space left/.test(text)) return 'backup drive is full';
  if (/already locked/.test(text)) return 'another backup is still running';
  if (/does not exist|unable to open config|is there a repository|no such file|permission denied/.test(text)) {
    return 'backup location not reachable';
  }
  return 'restic error, see server log';
}

/** Creates the backup repository. Done once by hand, so a missing drive never gets a new empty one. */
export async function initRepository(config: Config): Promise<'created' | 'exists'> {
  const env = resticEnv(config);
  try {
    await run('restic', ['cat', 'config'], env);
    return 'exists';
  } catch {
    await run('restic', ['init'], env);
    return 'created';
  }
}

async function filesToBackUp(config: Config): Promise<string[]> {
  try {
    return (await stat(config.filesDir)).isDirectory() ? [config.filesDir] : [];
  } catch {
    return [];
  }
}

export interface BackupResult {
  ok: boolean;
  detail: string | null;
}

export async function runBackup(
  config: Config,
  db: Db,
  log: { warn: (o: object, msg: string) => void },
): Promise<BackupResult> {
  return withBackupTurn(config, () => backupNow(config, db, log));
}

/**
 * One backup or restore at a time, also across processes (the nightly backup and one started by
 * hand). The database releases this lock by itself if the process dies, so it never goes stale.
 * While it is held, no other KAzuGuru backup runs, so any restic lock left in the repository is
 * from a backup that was stopped, for example by a power cut, and is removed.
 */
async function withBackupTurn<T>(config: Config, work: () => Promise<T>): Promise<T> {
  const turn = new pg.Client({ connectionString: config.databaseUrl });
  await turn.connect();
  try {
    await turn.query('select pg_advisory_lock(3)');
    if (config.backupRepository && config.backupPassword) {
      await run('restic', ['unlock', '--remove-all'], resticEnv(config)).catch(() => {
        // An unreachable repository is reported by the step that needs it.
      });
    }
    return await work();
  } finally {
    await turn.end();
  }
}

async function backupNow(config: Config, db: Db, log: { warn: (o: object, msg: string) => void }): Promise<BackupResult> {
  await setState(db, LAST_BACKUP_KEY, new Date().toISOString());
  let result: BackupResult;
  try {
    const restic = resticEnv(config);
    await rm(STAGING, { recursive: true, force: true });
    await mkdir(STAGING, { recursive: true });
    await run('pg_dump', ['--format=custom', '--no-owner', `--file=${join(STAGING, DUMP_NAME)}`], postgresEnv(config.databaseUrl));
    await run(
      'restic',
      ['backup', ...WAIT_FOR_LOCK, '--host', 'kazuguru', '--tag', 'kazuguru', STAGING, ...(await filesToBackUp(config))],
      restic,
    );
    await run(
      'restic',
      ['forget', ...WAIT_FOR_LOCK, '--host', 'kazuguru', '--keep-daily', '7', '--keep-weekly', '4', '--keep-monthly', '12', '--prune'],
      restic,
    );
    result = { ok: true, detail: null };
  } catch (error) {
    const stderr = error instanceof CommandError ? error.stderr.slice(-500) : String(error);
    log.warn({ command: error instanceof CommandError ? error.command : undefined, stderr }, 'backup failed');
    result = { ok: false, detail: reasonFor(error) };
  } finally {
    await rm(STAGING, { recursive: true, force: true });
  }
  // Backups belong to the server, not to an account: every device shows them.
  await logActivity(db, { event: result.ok ? 'backup finished' : 'backup failed', userId: null, detail: result.detail });
  return result;
}

/**
 * Restores the latest backup into a database that must be empty, which is created if needed.
 * With `files`, the files folder is restored too.
 */
export async function restoreBackup(
  config: Config,
  options: { database: string; files: boolean; snapshot?: string },
): Promise<void> {
  if (!/^[a-z_][a-z0-9_]*$/.test(options.database)) throw new Error('Use a database name of lowercase letters, digits and _.');
  await withBackupTurn(config, () => restoreNow(config, options));
}

async function restoreNow(config: Config, options: { database: string; files: boolean; snapshot?: string }): Promise<void> {
  const restic = resticEnv(config);
  const target = await mkdtemp(join(tmpdir(), 'kazuguru-restore-'));
  try {
    await run('restic', ['restore', ...WAIT_FOR_LOCK, options.snapshot ?? 'latest', '--host', 'kazuguru', '--target', target], restic);

    const admin = new pg.Client({ connectionString: config.databaseUrl });
    await admin.connect();
    try {
      const exists = await admin.query('select 1 from pg_database where datname = $1', [options.database]);
      if (!exists.rowCount) await admin.query(`create database ${options.database}`);
    } finally {
      await admin.end();
    }
    const targetUrl = new URL(config.databaseUrl);
    targetUrl.pathname = `/${options.database}`;
    const check = new pg.Client({ connectionString: targetUrl.toString() });
    await check.connect();
    try {
      const tables = await check.query(`select 1 from information_schema.tables where table_schema = 'public' limit 1`);
      if (tables.rowCount) throw new Error(`Database ${options.database} is not empty. Restore only into an empty database.`);
    } finally {
      await check.end();
    }
    await run(
      'pg_restore',
      ['--no-owner', '--no-privileges', '--exit-on-error', `--dbname=${options.database}`, join(target, STAGING, DUMP_NAME)],
      postgresEnv(targetUrl.toString()),
    );

    if (options.files) {
      const restored = join(target, config.filesDir);
      await mkdir(config.filesDir, { recursive: true });
      for (const name of await readdir(restored).catch(() => [])) {
        await run('cp', ['-a', join(restored, name), config.filesDir], {});
      }
    }
  } finally {
    await rm(target, { recursive: true, force: true });
  }
}
