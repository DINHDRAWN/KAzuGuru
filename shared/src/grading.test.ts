import { describe, expect, it } from 'vitest';
import { countingScore, gradeOnDevice, numberMatches, parseNumber } from './grading.ts';

describe('E4: multiple choice and numbers are graded by code', () => {
  const choice = { type: 'multiple_choice' as const, points: 1, solution: { correct: 2, explanation: '' } };
  const numeric = { type: 'numeric' as const, points: 2, solution: { value: 2.5, tolerance: 0.01, unit: null, explanation: '' } };

  it('gives full points or none for multiple choice', () => {
    expect(gradeOnDevice(choice, { choice: 2 })).toBe(1);
    expect(gradeOnDevice(choice, { choice: 0 })).toBe(0);
  });

  it('accepts numbers within the tolerance', () => {
    expect(gradeOnDevice(numeric, { value: 2.505, working: '' })).toBe(2);
    expect(gradeOnDevice(numeric, { value: 2.52, working: '' })).toBe(0);
    expect(gradeOnDevice(numeric, { value: null, working: '' })).toBe(0);
    // A rounding error is never a wrong answer, even with tolerance 0.
    expect(numberMatches(0.1 + 0.2, 0.3, 0)).toBe(true);
  });

  it('leaves open text and code to other grading', () => {
    expect(gradeOnDevice({ type: 'open_text', points: 4, solution: { answer: 'x', explanation: '' } }, { text: 'x' })).toBeNull();
  });

  it('reads numbers as people type them', () => {
    expect(parseNumber('2,5')).toBe(2.5);
    expect(parseNumber(' 1500 ')).toBe(1500);
    expect(parseNumber('1 500')).toBe(1500);
    expect(parseNumber('1,500,000')).toBe(1_500_000);
    expect(parseNumber('1.500,5')).toBe(1500.5);
    expect(parseNumber('−3.2')).toBe(-3.2);
    expect(parseNumber('1e-3')).toBe(0.001);
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
});

describe('the score that counts (SPEC, Data model)', () => {
  it('is the points set by hand, then the AI grade, then the own score', () => {
    expect(countingScore({ override_score: 1, ai_score: 3, self_score: 4 })).toBe(1);
    expect(countingScore({ override_score: null, ai_score: 3, self_score: 4 })).toBe(3);
    expect(countingScore({ override_score: null, ai_score: null, self_score: 4 })).toBe(4);
    expect(countingScore({ override_score: null, ai_score: null, self_score: null })).toBeNull();
  });
});
