import { logDeviceEvent } from '../db/activity.ts';
import { db } from '../db/db.ts';
import { todayLocal } from './dates.ts';

/**
 * SPEC, Privacy: an export of all data, as one JSON file. It is made from the data on this
 * device (rule 1), which the sync keeps equal to the server. The export is logged (L2).
 */
export async function exportAllData(): Promise<void> {
  const notDeleted = <T extends { deleted_at: string | null }>(rows: T[]) => rows.filter((r) => r.deleted_at === null);
  const data = {
    app: 'KAzuGuru',
    exported_at: new Date().toISOString(),
    courses: notDeleted(await db.courses.toArray()),
    topics: notDeleted(await db.topics.toArray()),
    files: notDeleted(await db.materials.toArray()),
    pages: notDeleted(await db.pages.toArray()),
    ai_spending: await db.ai_budgets.toArray(),
    questions_and_answers: notDeleted(await db.messages.toArray()),
    summaries: notDeleted(await db.summaries.toArray()),
    exercise_sets: notDeleted(await db.exercise_sets.toArray()),
    exercises: notDeleted(await db.exercises.toArray()),
    attempts: notDeleted(await db.attempts.toArray()),
    mock_exams: notDeleted(await db.exams.toArray()),
    mock_exam_sittings: notDeleted(await db.exam_runs.toArray()),
    activity: await db.activity.orderBy('happened_at').toArray(),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `kazuguru-export-${todayLocal()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  await logDeviceEvent('data exported');
}
