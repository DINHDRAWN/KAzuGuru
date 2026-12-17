import { isDue, localDay, repetition, topicScore, type Attempt, type Course } from '@kazuguru/shared';
import { db } from './db.ts';
import { practiceExercises } from './exercises.ts';

/**
 * Repetition (R1–R4), worked out from the attempts on this device whenever it is shown, also
 * offline. Nothing is stored, so a grade that arrives later changes it by itself.
 */

export interface DueExercise {
  exerciseId: string;
  courseId: string;
  due: string;
}

async function activeCourses(): Promise<Course[]> {
  return (await db.courses.toArray()).filter((c) => c.deleted_at === null && !c.archived);
}

function byExercise(attempts: Attempt[]): Map<string, Attempt[]> {
  const map = new Map<string, Attempt[]>();
  for (const a of attempts) {
    if (a.deleted_at !== null) continue;
    map.set(a.exercise_id, [...(map.get(a.exercise_id) ?? []), a]);
  }
  return map;
}

/** R1: the exercises due today, the longest due first. */
export async function dueExercises(courseId?: string, today = localDay(new Date())): Promise<DueExercise[]> {
  const courses = (await activeCourses()).filter((c) => !courseId || c.id === courseId);
  const due: DueExercise[] = [];
  for (const course of courses) {
    const attempts = byExercise(await db.attempts.where('course_id').equals(course.id).toArray());
    for (const exercise of await practiceExercises(course.id)) {
      const rep = repetition(attempts.get(exercise.id) ?? [], course.exam_date);
      if (isDue(rep, today, course.exam_date)) due.push({ exerciseId: exercise.id, courseId: course.id, due: rep.due! });
    }
  }
  return due.sort((a, b) => a.due.localeCompare(b.due) || a.courseId.localeCompare(b.courseId));
}

export interface TopicStats {
  topicId: string;
  courseId: string;
  name: string;
  exercises: number;
  /** R4: out of 100; null before the first graded attempt. */
  score: number | null;
}

/** R4: each topic's exercises and score, for one course or all of them. */
export async function topicStats(courseId?: string): Promise<TopicStats[]> {
  const courses = (await activeCourses()).filter((c) => !courseId || c.id === courseId);
  const stats: TopicStats[] = [];
  for (const course of courses) {
    const topics = (await db.topics.where('course_id').equals(course.id).toArray()).filter((t) => t.deleted_at === null);
    const exercises = await practiceExercises(course.id);
    const attempts = byExercise(await db.attempts.where('course_id').equals(course.id).toArray());
    for (const topic of topics.sort((a, b) => a.position - b.position)) {
      const own = exercises.filter((e) => e.topic_id === topic.id);
      stats.push({
        topicId: topic.id,
        courseId: course.id,
        name: topic.name,
        exercises: own.length,
        score: topicScore(own.flatMap((e) => attempts.get(e.id) ?? [])),
      });
    }
  }
  return stats;
}

/** Home: the weakest practised topics of all courses, lowest score first. */
export async function weakestTopics(count = 3): Promise<TopicStats[]> {
  return (await topicStats())
    .filter((t) => t.score !== null)
    .sort((a, b) => a.score! - b.score!)
    .slice(0, count);
}
