import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db.ts';
import { getCourse, listCourses } from './courses.ts';
import { listTopics } from './topics.ts';
import { currentBudget, getMaterial, getPage, listMaterials } from './materials.ts';
import { getMessage, getTicked, listConversation, listSaved, shownSources } from './messages.ts';
import type { Message } from '@kazuguru/shared';

/** Screens read through these hooks, so they update by themselves when the local data changes. */

export function useCourses() {
  return useLiveQuery(listCourses, []);
}

/** undefined while loading, null if the course does not exist (any more). */
export function useCourse(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getCourse(id)) ?? null) : null), [id]);
}

export function useTopics(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? listTopics(courseId) : []), [courseId]);
}

/** Number of topics per course id. */
export function useTopicCounts() {
  return useLiveQuery(async () => {
    const counts = new Map<string, number>();
    await db.topics.each((t) => {
      if (t.deleted_at === null) counts.set(t.course_id, (counts.get(t.course_id) ?? 0) + 1);
    });
    return counts;
  }, []);
}

export function useMaterials(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? listMaterials(courseId) : []), [courseId]);
}

/** undefined while loading, null if the file does not exist (any more). */
export function useMaterial(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getMaterial(id)) ?? null) : null), [id]);
}

/** undefined while loading, null if the page is not on this device (yet). */
export function usePage(materialId: string | undefined, pageNumber: number) {
  return useLiveQuery(async () => (materialId ? ((await getPage(materialId, pageNumber)) ?? null) : null), [materialId, pageNumber]);
}

/** Bytes sent so far for files waiting to be uploaded, by file id. */
export function useUploads() {
  return useLiveQuery(async () => new Map((await db.uploads.toArray()).map((u) => [u.id, { sent: u.sent, size: u.file.size }])), []);
}

/** This month's AI spending; null before the first fetch from the server. */
export function useBudget() {
  return useLiveQuery(async () => (await currentBudget()) ?? null, []);
}

/** A7: a conversation in Ask, oldest first. */
export function useConversation(conversationId: string | undefined) {
  return useLiveQuery(async () => (conversationId ? listConversation(conversationId) : []), [conversationId]);
}

/** undefined while loading, null if the message does not exist (any more). */
export function useMessage(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getMessage(id)) ?? null) : null), [id]);
}

export function useSaved(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? listSaved(courseId) : []), [courseId]);
}

/** The sources of an answer that may be shown (rule 4), with their pages. */
export function useShownSources(answer: Message | null | undefined) {
  return useLiveQuery(async () => (answer ? shownSources(answer) : []), [answer?.id, answer?.updated_at]);
}

/** The files ticked for the next question; undefined while loading, null if never chosen. */
export function useTicked(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? ((await getTicked(courseId)) ?? null) : null), [courseId]);
}
