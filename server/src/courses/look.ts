import { nextCourseColor } from '@kazuguru/shared';
import type { Db } from '../db/db.ts';
import { serverUpdate } from '../sync/server-write.ts';

/**
 * C6: a course made by an app from before milestone 10 arrives without an icon and colour. The
 * server gives it the book icon and the first colour no other course uses, as a server change, so
 * every device shows the same.
 */
export async function giveCourseLook(db: Db, userId: string, courseId: string, values: Record<string, unknown>): Promise<void> {
  const others = await db.query<{ color: string | null }>(
    'select color from courses where user_id = $1 and id <> $2 and deleted_at is null',
    [userId, courseId],
  );
  const fields: Record<string, unknown> = {};
  if (!values.icon) fields.icon = 'book';
  if (!values.color) fields.color = nextCourseColor(others.rows.map((r) => r.color));
  await serverUpdate(db, 'courses', { id: courseId }, fields);
}
