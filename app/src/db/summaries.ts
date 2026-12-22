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

/** "Slides 2.pdf, pages 9–16" for each file with missing pages (S6). */
export async function missingPages(pageIds: string[]): Promise<string[]> {
  if (pageIds.length === 0) return [];
  const pages = (await db.pages.bulkGet(pageIds)).filter((p) => p !== undefined);
  const byFile = new Map<string, number[]>();
  for (const page of pages) byFile.set(page.material_id, [...(byFile.get(page.material_id) ?? []), page.page_number]);
  const lines: string[] = [];
  for (const [materialId, numbers] of byFile) {
    const file = (await db.materials.get(materialId))?.name ?? 'A file';
    lines.push(`${file}, ${pageRanges(numbers)}`);
  }
  // Pages not on this device yet are counted.
  const unknown = pageIds.length - pages.length;
  if (unknown > 0) lines.push(`${unknown} more ${unknown === 1 ? 'page' : 'pages'}`);
  return lines;
}

/** [9, 10, 11, 14] → "pages 9–11 and 14"; [3] → "page 3". */
export function pageRanges(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    parts.push(i === j ? `${sorted[i]}` : `${sorted[i]}–${sorted[j]}`);
    i = j + 1;
  }
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]!;
  return `${sorted.length === 1 ? 'page' : 'pages'} ${list}`;
}
