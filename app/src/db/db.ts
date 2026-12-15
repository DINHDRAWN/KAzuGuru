import Dexie, { type EntityTable } from 'dexie';
import { newId, nowIso, type OutboxEntry, type SyncedTable } from '@kazuguru/shared';
import type { Course, Topic } from '@kazuguru/shared';

/**
 * The local database. Screens read from and write to it, never to the server (rule 1).
 * Later milestones add tables with new Dexie versions; existing data stays.
 */
export class KazuguruDb extends Dexie {
  courses!: EntityTable<Course, 'id'>;
  topics!: EntityTable<Topic, 'id'>;
  outbox!: EntityTable<OutboxEntry, 'seq'>;

  constructor(name = 'kazuguru') {
    super(name);
    this.version(1).stores({
      courses: 'id, updated_at',
      topics: 'id, course_id, [course_id+position]',
      outbox: '++seq, change_id, table, record_id',
    });
  }
}

export const db = new KazuguruDb();

/** Adds the outbox entry for one change. Call only inside a transaction that includes `outbox`. */
export async function recordChange(
  table: SyncedTable,
  recordId: string,
  op: OutboxEntry['op'],
  fields: Record<string, unknown>,
  changedAt: string,
): Promise<void> {
  await db.outbox.add({ change_id: newId(), table, record_id: recordId, op, fields, changed_at: changedAt });
}

export { nowIso };
