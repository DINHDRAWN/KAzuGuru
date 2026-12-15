import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db.ts';
import { getCourse, listCourses } from './courses.ts';
import { listTopics } from './topics.ts';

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
