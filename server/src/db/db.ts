import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

// Timestamps travel as ISO strings, dates as YYYY-MM-DD and change numbers as numbers,
// exactly as the app stores them.
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString());
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createPool(databaseUrl: string): Db {
  return new pg.Pool({ connectionString: databaseUrl, max: 10 });
}

/** Runs `work` in one transaction. */
export async function transaction<T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  try {
    await tx.query('begin');
    const result = await work(tx);
    await tx.query('commit');
    return result;
  } catch (error) {
    await tx.query('rollback');
    throw error;
  } finally {
    tx.release();
  }
}

/**
 * Every write that gives rows a new change number takes this lock first, so change numbers are
 * committed in order and a device fetching "everything after number n" never skips a change.
 * It is held until the end of the transaction.
 */
export async function lockChanges(tx: Tx): Promise<void> {
  await tx.query('select pg_advisory_xact_lock(1)');
}

export function isPool(db: Db | Tx): db is Db {
  return db instanceof pg.Pool;
}

const MIGRATIONS = new URL('./migrations/', import.meta.url);

/** Applies the SQL files in migrations/ that have not run yet, in name order. */
export async function migrate(db: Db): Promise<string[]> {
  await db.query('create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())');
  const done = new Set((await db.query<{ name: string }>('select name from migrations')).rows.map((r) => r.name));
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(new URL(file, MIGRATIONS), 'utf8');
    await transaction(db, async (tx) => {
      // Only one server applies migrations at a time.
      await tx.query('select pg_advisory_xact_lock(4711)');
      const again = await tx.query('select 1 from migrations where name = $1', [file]);
      if (again.rowCount) return;
      await tx.query(sql);
      await tx.query('insert into migrations (name) values ($1)', [file]);
      applied.push(file);
    });
  }
  return applied;
}

export async function getState(db: Db | Tx, key: string): Promise<string | null> {
  const r = await db.query<{ value: string }>('select value from server_state where key = $1', [key]);
  return r.rows[0]?.value ?? null;
}

export async function setState(db: Db | Tx, key: string, value: string): Promise<void> {
  await db.query(
    'insert into server_state (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value',
    [key, value],
  );
}
