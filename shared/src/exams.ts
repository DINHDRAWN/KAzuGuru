import { countingScore } from './grading.ts';
import type { Attempt, Exam, ExamRun, Exercise } from './types.ts';

/**
 * M3: the time left of a sitting. It is counted from the start, so it stays right when the app
 * is closed and opened again, also without a connection.
 */
export function timeLeftMs(run: Pick<ExamRun, 'started_at'>, exam: Pick<Exam, 'duration_minutes'>, now = Date.now()): number {
  return Math.max(0, Date.parse(run.started_at) + exam.duration_minutes * 60_000 - now);
}

/** Minutes and seconds, as on screen 33: "52:18", also "90:00" for a 90-minute exam. */
export function formatTimeLeft(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(total / 60))}:${two(total % 60)}`;
}

export interface TopicResult {
  topicId: string | null;
  points: number;
  max: number;
  /** Points of answers that still wait for a grade. */
  open: number;
  /** Questions with fewer than all points. */
  lost: number;
}

export interface ExamResult {
  /** Points graded so far. */
  points: number;
  max: number;
  /** Points of answers still waiting for a grade (M4). */
  open: number;
  waiting: number;
  byTopic: TopicResult[];
}

/**
 * M4: the result of a sitting, by topic. An unanswered question counts as 0 points; an answer
 * without any grade yet is open.
 */
export function examResult(exercises: Exercise[], attempts: Attempt[]): ExamResult {
  const byTopic = new Map<string | null, TopicResult>();
  let points = 0;
  let max = 0;
  let open = 0;
  let waiting = 0;
  for (const exercise of exercises) {
    const attempt = attempts.find((a) => a.exercise_id === exercise.id);
    const score = attempt ? countingScore(attempt) : 0;
    const topic = byTopic.get(exercise.topic_id) ?? { topicId: exercise.topic_id, points: 0, max: 0, open: 0, lost: 0 };
    topic.max += exercise.points;
    max += exercise.points;
    if (score === null) {
      topic.open += exercise.points;
      open += exercise.points;
      waiting++;
    } else {
      topic.points += score;
      points += score;
      if (score < exercise.points) topic.lost++;
    }
    byTopic.set(exercise.topic_id, topic);
  }
  return { points, max, open, waiting, byTopic: [...byTopic.values()] };
}

/** The weakest topics of a result: the lowest share of points first. */
export function weakestTopics(result: ExamResult, count = 2): (string | null)[] {
  return result.byTopic
    .filter((t) => t.max - t.open > 0)
    .sort((a, b) => a.points / (a.max - a.open) - b.points / (b.max - b.open))
    .slice(0, count)
    .map((t) => t.topicId);
}
