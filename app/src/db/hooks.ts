import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db.ts';
import { getCourse, listCourses } from './courses.ts';
import { listTopics } from './topics.ts';
import { currentBudget, getMaterial, getPage, listMaterials } from './materials.ts';
import { getMessage, getTicked, listConversation, listSaved, shownSources } from './messages.ts';
import { getAttempt, getExercise, getPhoto, getSet, listSets, openSets, practiceExercises, roundResults } from './exercises.ts';
import { examExercises, getExam, getRun, listExams, listRuns, runAttempts, runResults } from './exams.ts';
import { dueExercises, topicStats, weakestTopics } from './repetition.ts';
import type { MessageSource } from '@kazuguru/shared';
import { getSummary, listConversationSummaries, listSavedSummaries, missingPages } from './summaries.ts';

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
/** S5: the summaries of a conversation in Ask. */
export function useConversationSummaries(conversationId: string | undefined) {
  return useLiveQuery(async () => (conversationId ? listConversationSummaries(conversationId) : []), [conversationId]);
}

/** undefined while loading, null if the summary does not exist (any more). */
export function useSummary(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getSummary(id)) ?? null) : null), [id]);
}

export function useSavedSummaries(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? listSavedSummaries(courseId) : []), [courseId]);
}

/** S6: the pages a summary could not read, by file: "Slides 2.pdf, pages 9–16". */
export function useMissingPages(summary: { id: string; missing_pages: string[] } | null | undefined) {
  return useLiveQuery(async () => (summary ? missingPages(summary.missing_pages) : []), [summary?.id, summary?.missing_pages.join()]);
}

export function useShownSources(answer: { id: string; updated_at: string; sources: MessageSource[] } | null | undefined) {
  return useLiveQuery(async () => (answer ? shownSources(answer) : []), [answer?.id, answer?.updated_at]);
}

/** The files ticked for the next question; undefined while loading, null if never chosen. */
export function useTicked(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? ((await getTicked(courseId)) ?? null) : null), [courseId]);
}

/** undefined while loading, null if the set does not exist (any more). */
export function useSet(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getSet(id)) ?? null) : null), [id]);
}

/** The end of a practice round, updated as grades arrive. */
export function useRoundResults(order: string[], attemptIds: Record<string, string>) {
  return useLiveQuery(() => roundResults(order, attemptIds), [order, attemptIds]);
}

/** E11: the course's practice sets with their exercises. */
export function useSets(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? listSets(courseId) : []), [courseId]);
}

export function useOpenSets(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? openSets(courseId) : []), [courseId]);
}

/** Exercises that can be practised, of a course or of one set. */
export function usePracticeExercises(courseId: string | undefined, setId?: string | null) {
  return useLiveQuery(async () => (courseId ? practiceExercises(courseId, setId) : []), [courseId, setId]);
}

export function useExercise(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getExercise(id)) ?? null) : null), [id]);
}

export function useAttempt(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getAttempt(id)) ?? null) : null), [id]);
}

/** E6: the photo of an answer, as kept on this device. */
export function usePhoto(attemptId: string | undefined) {
  return useLiveQuery(async () => (attemptId ? ((await getPhoto(attemptId)) ?? null) : null), [attemptId]);
}

/** The pages of an exercise's sources, with their files. */
export function useSourcePages(pageIds: string[] | undefined) {
  return useLiveQuery(async () => {
    const result = [];
    for (const id of pageIds ?? []) {
      const page = await db.pages.get(id);
      if (!page || page.deleted_at) continue;
      result.push({ page, material: await db.materials.get(page.material_id) });
    }
    return result;
  }, [pageIds?.join(',')]);
}

export function useExams(courseId: string | undefined) {
  return useLiveQuery(async () => (courseId ? listExams(courseId) : []), [courseId]);
}

/** undefined while loading, null if the exam does not exist (any more). */
export function useExam(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getExam(id)) ?? null) : null), [id]);
}

/** M7: every handed-in sitting of an exam with its points, newest first. */
export function useRunResults(examId: string | undefined) {
  return useLiveQuery(async () => {
    const exam = examId ? await getExam(examId) : undefined;
    return exam ? runResults(exam) : [];
  }, [examId]);
}

export function useRuns(examId: string | undefined) {
  return useLiveQuery(async () => (examId ? listRuns(examId) : []), [examId]);
}

export function useRun(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await getRun(id)) ?? null) : null), [id]);
}

/** The questions of an exam in order; undefined while loading. */
export function useExamExercises(examId: string | undefined) {
  return useLiveQuery(async () => {
    const exam = examId ? await getExam(examId) : undefined;
    return exam ? examExercises(exam) : [];
  }, [examId]);
}

export function useRunAttempts(runId: string | undefined) {
  return useLiveQuery(async () => (runId ? runAttempts(runId) : []), [runId]);
}

/** R1: exercises due today, of one course or of all; undefined while loading. */
export function useDue(courseId?: string) {
  return useLiveQuery(() => dueExercises(courseId), [courseId]);
}

/** R4: topics with their exercises and scores. */
export function useTopicStats(courseId?: string) {
  return useLiveQuery(() => topicStats(courseId), [courseId]);
}

export function useWeakestTopics() {
  return useLiveQuery(() => weakestTopics(), []);
}
