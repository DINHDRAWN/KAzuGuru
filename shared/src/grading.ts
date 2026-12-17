import type { Attempt, AttemptAnswer, Exercise, MultipleChoiceSolution, NumericSolution } from './types.ts';

/**
 * Grading that is always done by code, never by AI (SPEC, Grading rules): multiple choice and
 * numbers, on the device, also offline (E4).
 */

/** Two numbers count as equal within the tolerance, and always within a tiny rounding error. */
export function numberMatches(given: number, expected: number, tolerance: number): boolean {
  if (!Number.isFinite(given)) return false;
  const allowed = Math.max(Math.abs(tolerance), Math.abs(expected) * 1e-9, 1e-12);
  return Math.abs(given - expected) <= allowed;
}

/** Reads a number as people type it: "2,5", "2.5", "1 500" or "1,500". */
export function parseNumber(text: string): number | null {
  let t = text.trim().replace(/[\s  ']/g, '').replace(/^−/, '-');
  if (t === '') return null;
  // Grouped thousands ("1,500,000" or "1.500.000,5") lose their separators; otherwise a comma
  // is a decimal point, as in German ("2,5").
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Points for a multiple choice or numeric answer; null for answers graded otherwise. */
export function gradeOnDevice(exercise: Pick<Exercise, 'type' | 'solution' | 'points'>, answer: AttemptAnswer): number | null {
  if (exercise.type === 'multiple_choice' && 'choice' in answer) {
    return answer.choice === (exercise.solution as MultipleChoiceSolution).correct ? exercise.points : 0;
  }
  if (exercise.type === 'numeric' && 'value' in answer) {
    const solution = exercise.solution as NumericSolution;
    return answer.value !== null && numberMatches(answer.value, solution.value, solution.tolerance) ? exercise.points : 0;
  }
  return null;
}

/** The score that counts: set by hand, then the AI's, then the device's or the user's own. */
export function countingScore(attempt: Pick<Attempt, 'override_score' | 'ai_score' | 'self_score'>): number | null {
  return attempt.override_score ?? attempt.ai_score ?? attempt.self_score;
}
