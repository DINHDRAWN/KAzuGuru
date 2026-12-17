import { countingScore } from './grading.ts';
import type { Attempt } from './types.ts';

/**
 * Repetition (R2, R3), calculated from attempts and never stored, so it cannot get out of step
 * (SPEC, Data model). Dates are days on the device's calendar, YYYY-MM-DD.
 */

/** R2: an exercise comes back after these numbers of days. */
export const INTERVALS = [1, 3, 7, 14, 30] as const;

/**
 * The step after an attempt. level is an index into INTERVALS; -1 before the first attempt.
 * Below 50% restarts at 1 day, 50–79% repeats the same interval, 80% or more moves up. An answer
 * that waits for its grade counts like 50–79% until the grade arrives.
 */
export function nextLevel(level: number, share: number | null): number {
  if (share === null) return Math.max(level, 0);
  if (share < 0.5) return 0;
  if (share < 0.8) return Math.max(level, 0);
  return Math.min(level + 1, INTERVALS.length - 1);
}

/** The day of a moment on this device's calendar. */
export function localDay(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

export interface Repetition {
  level: number;
  /** The day it is due again; null if never practised, or if no day fits before the exam. */
  due: string | null;
}

/**
 * R2, R3: when an exercise is due, from its attempts. A repetition that would come after the
 * exam is moved to the day before it; if that day has already come, there is none.
 */
export function repetition(attempts: Pick<Attempt, 'created_at' | 'max_points' | 'override_score' | 'ai_score' | 'self_score'>[], examDate: string | null): Repetition {
  if (attempts.length === 0) return { level: -1, due: null };
  const sorted = [...attempts].sort((a, b) => a.created_at.localeCompare(b.created_at));
  let level = -1;
  for (const attempt of sorted) {
    const score = countingScore(attempt);
    level = nextLevel(level, score === null ? null : score / Math.max(attempt.max_points, 1e-9));
  }
  const lastDay = localDay(sorted.at(-1)!.created_at);
  let due = addDays(lastDay, INTERVALS[level]!);
  if (examDate) {
    const dayBefore = addDays(examDate, -1);
    if (due > dayBefore) due = dayBefore;
    if (due <= lastDay) return { level, due: null };
  }
  return { level, due };
}

/** Due today: its day has come, and the course's exam is not today or over (R3). */
export function isDue(rep: Repetition, today: string, examDate: string | null): boolean {
  if (rep.due === null || rep.due > today) return false;
  return !examDate || today < examDate;
}

/** R4: a topic's score out of 100, the average share of points of its last 10 graded attempts. */
export function topicScore(attempts: Pick<Attempt, 'created_at' | 'max_points' | 'override_score' | 'ai_score' | 'self_score'>[]): number | null {
  const graded = attempts
    .filter((a) => countingScore(a) !== null && a.max_points > 0)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 10);
  if (graded.length === 0) return null;
  const average = graded.reduce((sum, a) => sum + countingScore(a)! / a.max_points, 0) / graded.length;
  return Math.round(average * 100);
}
