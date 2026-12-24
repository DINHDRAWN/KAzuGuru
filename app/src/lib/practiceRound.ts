import { addDays } from '@kazuguru/shared';
import { formatDate } from './dates.ts';

/** One answered exercise of a finished round. */
export interface RoundResult {
  /** Its points; null while the answer waits for its grade. */
  points: number | null;
  max: number;
  /** R2: the day it is due again; null if no day fits before the exam. */
  due: string | null;
}

export interface RoundTotals {
  /** Points of the graded answers. */
  points: number;
  /** Points of all answers. */
  max: number;
  /** Answers that wait for their grade. */
  waiting: number;
  /** Answers that lost points: these can be practised again at once. */
  missed: number;
}

export function roundTotals(results: RoundResult[]): RoundTotals {
  return {
    points: results.reduce((sum, r) => sum + (r.points ?? 0), 0),
    max: results.reduce((sum, r) => sum + r.max, 0),
    waiting: results.filter((r) => r.points === null).length,
    missed: results.filter((r) => r.points !== null && r.points < r.max).length,
  };
}

/**
 * R2 in words, so the round says what happens next: "They come back on Home tomorrow." or
 * "On Home again: 2 tomorrow, 1 on 31 Dec 2026." Null if none comes back before the exam.
 */
export function comesBackText(days: (string | null)[], today: string): string | null {
  const counts = new Map<string, number>();
  for (const day of days) if (day) counts.set(day, (counts.get(day) ?? 0) + 1);
  if (counts.size === 0) return null;
  const when = (day: string) => (day === today ? 'today' : day === addDays(today, 1) ? 'tomorrow' : `on ${formatDate(day)}`);
  const groups = [...counts].sort(([a], [b]) => a.localeCompare(b));
  if (groups.length === 1) {
    const [day, n] = groups[0]!;
    const who = n < days.length ? `${n} ${n === 1 ? 'comes' : 'come'}` : n === 1 ? 'It comes' : 'They come';
    return `${who} back on Home ${when(day)}.`;
  }
  return `On Home again: ${groups.map(([day, n]) => `${n} ${when(day)}`).join(', ')}.`;
}
