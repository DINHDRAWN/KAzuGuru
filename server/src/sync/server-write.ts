import { stamp, type SyncedTable } from '@kazuguru/shared';
import { isPool, lockChanges, transaction, type Db, type Tx } from '../db/db.ts';

/** Stamps of changes made by the server use this id in place of a device id. */
export const SERVER_ID = '00000000-0000-0000-0000-000000000000';

const SAFE_NAME = /^[a-z_]+$/;

/**
 * Changes fields of synced records on the server, for example the progress of a file. Each field
 * gets the server's time as its change time, so devices take the new value (sync rule 5), and the
 * records get a new change number, so devices fetch them.
 */
export async function serverUpdate(
  db: Db | Tx,
  table: SyncedTable,
  where: { id: string } | { column: string; equals: string },
  fields: Record<string, unknown>,
): Promise<void> {
  if (isPool(db)) return transaction(db, (tx) => serverUpdate(tx, table, where, fields));
  const columns = Object.keys(fields);
  if (columns.length === 0) return;
  for (const name of [table, ...columns]) if (!SAFE_NAME.test(name)) throw new Error(`bad name ${name}`);
  await lockChanges(db);
  const now = new Date().toISOString();
  const times = Object.fromEntries(columns.map((c) => [c, stamp(now, SERVER_ID)]));
  const sets = columns.map((c, i) => `${c} = $${i + 3}`);
  const [whereColumn, whereValue] = 'id' in where ? ['id', where.id] : [where.column, where.equals];
  if (!SAFE_NAME.test(whereColumn)) throw new Error(`bad name ${whereColumn}`);
  await db.query(
    `update ${table} set ${sets.join(', ')}, field_times = field_times || $1::jsonb, updated_at = $2,
       seq = nextval('change_seq') where ${whereColumn} = $${columns.length + 3}`,
    [times, now, ...Object.values(fields), whereValue],
  );
}

/** The field times of a record made by the server, for all of its synced fields. */
export function serverStamps(fields: string[], now = new Date().toISOString()): Record<string, string> {
  return Object.fromEntries(fields.map((f) => [f, stamp(now, SERVER_ID)]));
}
