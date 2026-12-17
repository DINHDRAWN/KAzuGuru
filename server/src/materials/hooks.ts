import type { Ai } from '../ai/ai.ts';
import type { Config } from '../config.ts';
import { lockChanges, transaction, type Db } from '../db/db.ts';
import type { AppliedChange, Session } from '../sync/sync.ts';
import { serverStamps } from '../sync/server-write.ts';
import { queueJob } from './process.ts';
import { removeMaterialFiles } from './storage.ts';

interface HookContext {
  config: Config;
  db: Db;
  ai: Ai;
  nudge: () => void;
}

/**
 * What follows a device's stored changes: a deleted file is removed, a retried or approved one
 * continues, a new topic is matched, a new monthly limit takes effect, a question is answered.
 */
export async function afterPush(ctx: HookContext, session: Session, applied: AppliedChange[]): Promise<void> {
  let work = false;
  for (const change of applied) {
    if (change.table === 'materials' && change.op === 'update') work = (await materialChanged(ctx, session, change)) || work;
    if (change.table === 'topics' && change.op === 'create') work = (await topicAdded(ctx, session, change)) || work;
    if (change.table === 'messages' && change.op === 'create' && change.values.role === 'user') {
      // A question: the server answers it, and the answer syncs back (A1).
      await queueJob(ctx.db, { userId: session.userId, kind: 'answer', messageId: change.id });
      work = true;
    }
    if (change.table === 'ai_budgets' && 'limit_eur' in change.values) {
      await ctx.ai.setLimit(session.userId, Number(change.values.limit_eur));
      // Work stopped at the limit tries again now.
      await ctx.db.query(
        `update jobs set status = 'queued', run_after = now() where user_id = $1 and status = 'waiting_for_budget'`,
        [session.userId],
      );
      work = true;
    }
  }
  if (work) ctx.nudge();
}

async function materialChanged(ctx: HookContext, session: Session, change: AppliedChange): Promise<boolean> {
  const id = change.id;
  const v = change.values;
  if (v.deleted_at) {
    await ctx.db.query(`update jobs set status = 'cancelled', updated_at = now() where material_id = $1 and status <> 'done'`, [id]);
    // The pages go with the file, on every device.
    await transaction(ctx.db, async (tx) => {
      await lockChanges(tx);
      const now = new Date().toISOString();
      await tx.query(
        `update pages set deleted_at = $2, updated_at = $2, field_times = field_times || $3::jsonb, seq = nextval('change_seq')
          where material_id = $1 and deleted_at is null`,
        [id, now, serverStamps(['deleted_at'], now)],
      );
    });
    await removeMaterialFiles(ctx.config.filesDir, session.userId, id);
    return false;
  }
  const material = (
    await ctx.db.query<{ status: string; page_count: number }>('select status, page_count from materials where id = $1', [id])
  ).rows[0];
  if (!material || material.status === 'uploading') return false;

  if ('topic_ids' in v) {
    // Different topics for the file: its pages are matched again.
    await ctx.db.query('update pages set labelled = false where material_id = $1', [id]);
    await ctx.db.query('delete from page_topics where page_id in (select id from pages where material_id = $1)', [id]);
  }
  if ('retry_at' in v || 'approved_at' in v || 'topic_ids' in v) {
    const waiting = await ctx.db.query(
      `update jobs set status = 'queued', attempts = 0, run_after = now(), updated_at = now()
        where material_id = $1 and kind = 'process_material' and status in ('failed', 'waiting_for_approval', 'waiting_for_budget', 'done')
        returning id`,
      [id],
    );
    if (!waiting.rowCount) await queueJob(ctx.db, { userId: session.userId, kind: 'process_material', materialId: id });
    return true;
  }
  return false;
}

/** A new topic in a course with whole-course files: their pages are matched against it. */
async function topicAdded(ctx: HookContext, session: Session, change: AppliedChange): Promise<boolean> {
  const courseId = change.values.course_id as string;
  const files = await ctx.db.query(
    `select 1 from materials where course_id = $1 and user_id = $2 and deleted_at is null and cardinality(topic_ids) = 0 limit 1`,
    [courseId, session.userId],
  );
  if (!files.rowCount) return false;
  await queueJob(ctx.db, { userId: session.userId, kind: 'match_topic', topicId: change.id });
  return true;
}
