import { describe, expect, it } from 'vitest';
import { addDays, INTERVALS, isDue, nextLevel, repetition, topicScore } from './repetition.ts';

/** An attempt on a day at a local time, with a share of its points. */
function attempt(day: string, share: number | null, hour = 10) {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return {
    created_at: new Date(y, m - 1, d, hour, 30).toISOString(),
    max_points: 4,
    override_score: null,
    ai_score: null,
    self_score: share === null ? null : share * 4,
  };
}

describe('M7 done when: due dates follow rule R2', () => {
  it('moves up along 1, 3, 7, 14 and 30 days with 80% or more', () => {
    expect(INTERVALS).toEqual([1, 3, 7, 14, 30]);
    const days = ['2027-01-04', '2027-01-05', '2027-01-08', '2027-01-15', '2027-01-29', '2027-02-28', '2027-03-30'];
    const expected = ['2027-01-05', '2027-01-08', '2027-01-15', '2027-01-29', '2027-02-28', '2027-03-30', '2027-04-29'];
    for (let i = 0; i < days.length; i++) {
      const attempts = days.slice(0, i + 1).map((d) => attempt(d, 1));
      expect(repetition(attempts, null).due, `after ${i + 1} correct answers`).toBe(expected[i]);
    }
  });

  it('restarts at 1 day below 50%, and repeats the interval at 50–79%', () => {
    const up = [attempt('2027-01-04', 1), attempt('2027-01-05', 0.9), attempt('2027-01-08', 0.85)];
    expect(repetition(up, null)).toEqual({ level: 2, due: '2027-01-15' });
    expect(repetition([...up, attempt('2027-01-15', 0.6)], null)).toEqual({ level: 2, due: '2027-01-22' });
    expect(repetition([...up, attempt('2027-01-15', 0.79)], null).due).toBe('2027-01-22');
    expect(repetition([...up, attempt('2027-01-15', 0.49)], null)).toEqual({ level: 0, due: '2027-01-16' });
    expect(repetition([attempt('2027-01-04', 0.5)], null).due).toBe('2027-01-05');
  });

  it('counts an answer that waits for its grade like 50–79%', () => {
    expect(nextLevel(2, null)).toBe(2);
    expect(nextLevel(-1, null)).toBe(0);
  });

  it('is not due before the first answer', () => {
    expect(repetition([], null)).toEqual({ level: -1, due: null });
    expect(isDue(repetition([], null), '2027-01-04', null)).toBe(false);
  });

  it('uses the device calendar: late at night still counts for that day', () => {
    expect(repetition([attempt('2027-01-31', 1, 23)], null).due).toBe('2027-02-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('M7 done when: due dates never pass the exam date (R3)', () => {
  it('moves a repetition after the exam to the day before it', () => {
    const attempts = [attempt('2027-01-04', 1), attempt('2027-01-05', 1), attempt('2027-01-08', 1)];
    // 7 days after 8 January would be 15 January; the exam is on the 12th.
    expect(repetition(attempts, '2027-01-12').due).toBe('2027-01-11');
    expect(repetition(attempts, '2027-02-12').due).toBe('2027-01-15');
  });

  it('has no repetition when the day before the exam has already come', () => {
    expect(repetition([attempt('2027-01-11', 1)], '2027-01-12').due).toBeNull();
  });

  it('is due until the day before the exam, and not on or after it', () => {
    const rep = { level: 1, due: '2027-01-08' };
    expect(isDue(rep, '2027-01-07', '2027-01-12')).toBe(false);
    expect(isDue(rep, '2027-01-08', '2027-01-12')).toBe(true);
    expect(isDue(rep, '2027-01-11', '2027-01-12')).toBe(true);
    expect(isDue(rep, '2027-01-12', '2027-01-12')).toBe(false);
    expect(isDue(rep, '2027-02-01', '2027-01-12')).toBe(false);
  });
});

describe('R4: topic scores', () => {
  it('average the last 10 graded attempts, out of 100', () => {
    const old = Array.from({ length: 5 }, (_, i) => attempt(`2027-01-0${i + 1}`, 0));
    const recent = Array.from({ length: 10 }, (_, i) => attempt(`2027-02-${String(i + 10)}`, i < 5 ? 1 : 0.5));
    expect(topicScore([...old, ...recent])).toBe(75);
    expect(topicScore([attempt('2027-01-01', null)])).toBeNull();
    expect(topicScore([])).toBeNull();
  });
});
