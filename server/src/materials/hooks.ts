import type { Ai } from '../ai/ai.ts';
import type { Config } from '../config.ts';
import { lockChanges, transaction, type Db } from '../db/db.ts';
import type { AppliedChange, Session } from '../sync/sync.ts';
import { serverStamps, serverUpdate } from '../sync/server-write.ts';
import { queueJob } from './process.ts';
import { finishExam } from '../exercises/create.ts';
import { nextSetTitle, removeSet } from '../exercises/remove.ts';
import { removeMaterialFiles } from './storage.ts';
import { summaryChanged } from '../summaries/write.ts';
import { giveCourseLook } from '../courses/look.ts';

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
    // C6: a course from an app made before icons and colours gets them from the server.
    if (change.table === 'courses' && change.op === 'create' && (!change.values.icon || !change.values.color)) {
      await giveCourseLook(ctx.db, session.userId, change.id, change.values);
    }
    if (change.table === 'materials' && change.op === 'update') work = (await materialChanged(ctx, session, change)) || work;
    if (change.table === 'topics' && change.op === 'create') work = (await topicAdded(ctx, session, change)) || work;
    if (change.table === 'messages' && change.op === 'create' && change.values.role === 'user') {
      // A question: the server answers it, and the answer syncs back (A1).
      await queueJob(ctx.db, { userId: session.userId, kind: 'answer', messageId: change.id });
      work = true;
    }
    if (change.table === 'exercise_sets') work = (await setChanged(ctx, session, change)) || work;
    // M6: a deleted mock exam takes its questions and sittings with it.
    if (change.table === 'exams' && change.values.deleted_at) await removeSet(ctx.db, session.userId, change.id);
    if (change.table === 'summaries' && change.op === 'update') {
      work = (await summaryChanged({ ...ctx, notify: () => {} }, session.userId, change.id, change.values)) || work;
    }
    if (change.table === 'attempts' && change.op === 'create' && change.values.grading_status === 'waiting_for_ai' && !change.values.has_photo) {
      // E5: an open text or code answer is graded by the AI. A photo answer waits for its photo.
      await queueJob(ctx.db, { userId: session.userId, kind: 'grade', attemptId: change.id });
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

/** E1, E9, E10: a new set is created; Stop keeps what is finished; "create the missing" continues. */
async function setChanged(ctx: HookContext, session: Session, change: AppliedChange): Promise<boolean> {
  if (change.op === 'create') {
    if (change.values.kind === 'practice' && !change.values.title) {
      // E11: a set from an app version that does not name its sets yet.
      const title = await nextSetTitle(ctx.db, session.userId, String(change.values.course_id), change.id);
      await serverUpdate(ctx.db, 'exercise_sets', { id: change.id }, { title });
    }
    if (change.values.from_summary_id) {
      // S7: flashcards are made on the device, without AI; their set is complete as it is.
      const count = Number(change.values.count);
      await serverUpdate(ctx.db, 'exercise_sets', { id: change.id }, { status: 'done', files_read: true, written: count, checked: count, ready: count });
      return false;
    }
    await queueJob(ctx.db, { userId: session.userId, kind: 'create_set', setId: change.id });
    return true;
  }
  const v = change.values;
  if (v.deleted_at) {
    // E11: its exercises go with it, on every device; a mock exam is not finished any more.
    await removeSet(ctx.db, session.userId, change.id);
    return false;
  }
  if (v.stop_at) {
    // A job that is running notices at its next batch; one that waits is stopped now.
    const waiting = await ctx.db.query(
      `update jobs set status = 'cancelled', updated_at = now() where set_id = $1 and status in ('queued', 'waiting_for_budget', 'failed') returning id`,
      [change.id],
    );
    if (waiting.rowCount) {
      await serverUpdate(ctx.db, 'exercise_sets', { id: change.id }, { status: 'stopped' });
      // A stopped mock exam keeps the questions that are finished.
      await finishExam(ctx.db, change.id);
    }
    return false;
  }
  if (v.retry_at) {
    await serverUpdate(ctx.db, 'exercise_sets', { id: change.id }, { status: 'queued', error: null, stop_at: null });
    const again = await ctx.db.query(
      `update jobs set status = 'queued', attempts = 0, progress = 0, run_after = now(), updated_at = now()
        where set_id = $1 and status in ('failed', 'done', 'cancelled', 'waiting_for_budget') returning id`,
      [change.id],
    );
    if (!again.rowCount) await queueJob(ctx.db, { userId: session.userId, kind: 'create_set', setId: change.id });
    return true;
  }
  return false;
}
