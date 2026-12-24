import { describe, expect, it } from 'vitest';
import { comesBackText, roundTotals } from './practiceRound.ts';

describe('the end of a practice round', () => {
  it('adds up the points, the answers waiting for a grade and those that lost points', () => {
    expect(
      roundTotals([
        { points: 1, max: 1, due: null },
        { points: 0, max: 1, due: null },
        { points: 2, max: 4, due: null },
        { points: null, max: 3, due: null },
      ]),
    ).toEqual({ points: 3, max: 9, waiting: 1, missed: 2 });
  });

  it('says when the exercises come back (R2)', () => {
    const today = '2026-12-24';
    expect(comesBackText(['2026-12-25'], today)).toBe('It comes back on Home tomorrow.');
    expect(comesBackText(['2026-12-25', '2026-12-25'], today)).toBe('They come back on Home tomorrow.');
    expect(comesBackText(['2026-12-25', '2026-12-25', '2026-12-31'], today)).toBe('On Home again: 2 tomorrow, 1 on 31 Dec 2026.');
    // One has no day left before the exam.
    expect(comesBackText(['2027-01-07', null], today)).toBe('1 comes back on Home on 7 Jan 2027.');
    expect(comesBackText([null, null], today)).toBeNull();
    expect(comesBackText([], today)).toBeNull();
  });
});
