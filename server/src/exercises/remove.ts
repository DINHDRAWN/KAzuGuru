import { lockChanges, transaction, type Db } from '../db/db.ts';
import { serverStamps } from '../sync/server-write.ts';

/**
 * E11, M6: a deleted set or mock exam takes its exercises, and a mock exam its sittings, with it, on
 * every device. Attempts stay as they are (rule 2); an attempt of a deleted exercise is no longer
 * shown or counted anywhere.
 */
export async function removeSet(db: Db, userId: string, setId: string): Promise<void> {
  await db.query(
    // A job that waits stops now; one that runs finds the set deleted at its next batch.
    `update jobs set status = 'cancelled', updated_at = now()
      where set_id = $1 and user_id = $2 and status in ('queued', 'waiting_for_budget', 'failed')`,
    [setId, userId],
  );
  await transaction(db, async (tx) => {
    await lockChanges(tx);
    const now = new Date().toISOString();
    const stamps = serverStamps(['deleted_at'], now);
    const gone = `deleted_at = $3, updated_at = $3, field_times = field_times || $4::jsonb, seq = nextval('change_seq')`;
    const args = [setId, userId, now, stamps];
    // A mock exam has the id of its set.
    await tx.query(`update exercise_sets set ${gone} where id = $1 and user_id = $2 and deleted_at is null`, args);
    await tx.query(`update exams set ${gone} where id = $1 and user_id = $2 and deleted_at is null`, args);
    await tx.query(`update exercises set ${gone} where set_id = $1 and user_id = $2 and deleted_at is null`, args);
    await tx.query(`update exam_runs set ${gone} where exam_id = $1 and user_id = $2 and deleted_at is null`, args);
  });
}

/** E11: "Exercises N" by the sets of a course made before it, for a set from an app that does not name its sets. */
export async function nextSetTitle(db: Db, userId: string, courseId: string, setId: string): Promise<string> {
  const r = await db.query<{ n: number }>(
    `select count(*)::int as n from exercise_sets s, (select created_at, id from exercise_sets where id = $3) me
      where s.user_id = $1 and s.course_id = $2 and s.kind = 'practice' and s.from_summary_id is null
        and (s.created_at, s.id) < (me.created_at, me.id)`,
    [userId, courseId, setId],
  );
  return `Exercises ${r.rows[0]!.n + 1}`;
}
