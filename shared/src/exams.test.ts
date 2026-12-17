import { describe, expect, it } from 'vitest';
import { examResult, formatTimeLeft, timeLeftMs, weakestTopics } from './exams.ts';
import type { Attempt, Exercise } from './types.ts';

describe('M3: the time left of a mock exam', () => {
  it('counts from the start, so closing the app changes nothing', () => {
    const run = { started_at: '2026-12-17T10:00:00.000Z' };
    const start = Date.parse(run.started_at);
    expect(timeLeftMs(run, { duration_minutes: 90 }, start)).toBe(90 * 60_000);
    expect(timeLeftMs(run, { duration_minutes: 90 }, start + 37 * 60_000 + 42_000)).toBe((52 * 60 + 18) * 1000);
    expect(timeLeftMs(run, { duration_minutes: 90 }, start + 2 * 3_600_000)).toBe(0);
  });

  it('shows minutes and seconds, also beyond an hour', () => {
    expect(formatTimeLeft((52 * 60 + 18) * 1000)).toBe('52:18');
    expect(formatTimeLeft(90 * 60_000)).toBe('90:00');
    expect(formatTimeLeft(400)).toBe('00:01');
    expect(formatTimeLeft(0)).toBe('00:00');
  });
});

describe('M4: the result by topic', () => {
  const exercise = (id: string, topic: string | null, points: number) => ({ id, topic_id: topic, points }) as Exercise;
  const attempt = (id: string, scores: Partial<Attempt>) =>
    ({ exercise_id: id, self_score: null, ai_score: null, override_score: null, ...scores }) as Attempt;

  it('adds graded points, counts unanswered as 0, and keeps waiting answers open', () => {
    const exercises = [exercise('a', 'T1', 2), exercise('b', 'T1', 6), exercise('c', 'T2', 4), exercise('d', 'T2', 3)];
    const result = examResult(exercises, [attempt('a', { self_score: 2 }), attempt('b', {}), attempt('c', { ai_score: 1, self_score: 4 })]);
    expect(result).toMatchObject({ points: 3, max: 15, open: 6, waiting: 1 });
    expect(result.byTopic).toEqual([
      { topicId: 'T1', points: 2, max: 8, open: 6, lost: 0 },
      { topicId: 'T2', points: 1, max: 7, open: 0, lost: 2 },
    ]);
    expect(weakestTopics(result, 1)).toEqual(['T2']);
  });
});
