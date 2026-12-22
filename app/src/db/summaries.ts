import type { Summary } from '@kazuguru/shared';
import { change, changeTime, db } from './db.ts';

/**
 * Summaries (S1–S6). The server writes them; this device reads them from the local database, and
 * only saves, stops, continues or deletes them (rule 1).
 */

export async function getSummary(id: string): Promise<Summary | undefined> {
  const summary = await db.summaries.get(id);
  return summary && summary.deleted_at === null ? summary : undefined;
}

/** The summaries of a conversation, oldest first. */
export async function listConversationSummaries(conversationId: string): Promise<Summary[]> {
  const summaries = await db.summaries
    .where('[conversation_id+created_at]')
    .between([conversationId, ''], [conversationId, '\uffff'])
    .toArray();
  return summaries.filter((s) => s.deleted_at === null);
}

/** S5: the saved summaries of a course, newest first. */
export async function listSavedSummaries(courseId: string): Promise<Summary[]> {
  const summaries = await db.summaries
    .where('course_id')
    .equals(courseId)
    .filter((s) => s.deleted_at === null && s.saved)
    .toArray();
  return summaries.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** S2: Stop keeps the finished part. */
export function stopSummary(id: string): Promise<void> {
  return change<Summary>('summaries', id, { stop_at: changeTime().now }, { status: 'stopped', reading_from: null, reading_to: null });
}

/** S6: read the pages that are left after Stop, or missing after a failed batch. */
export function continueSummary(id: string): Promise<void> {
  return change<Summary>('summaries', id, { retry_at: changeTime().now }, { status: 'writing', error: null });
}

/** S5: keep under Saved, or remove from there. */
export function setSummarySaved(id: string, saved: boolean): Promise<void> {
  return change<Summary>('summaries', id, { saved });
}

/** The summaries of a course go with it. */
export async function deleteCourseSummaries(courseId: string): Promise<void> {
  const summaries = await db.summaries.where('course_id').equals(courseId).filter((s) => s.deleted_at === null).toArray();
  for (const summary of summaries) await change<Summary>('summaries', summary.id, { deleted_at: changeTime().now });
}
