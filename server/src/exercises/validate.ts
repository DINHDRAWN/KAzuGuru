import {
  findQuote,
  numberMatches,
  type AttemptFeedback,
  type ExerciseType,
  type MultipleChoiceSolution,
  type NumericSolution,
  type RubricItem,
  type TextSolution,
} from '@kazuguru/shared';
import type { CheckResult, GradeFromAi, WrittenExercise } from './prompts.ts';

/** An exercise that passed step 5 (SPEC, AI design), ready for the second call. */
export interface CheckedFields {
  type: ExerciseType;
  topic_id: string | null;
  prompt: string;
  options: string[] | null;
  solution: MultipleChoiceSolution | NumericSolution | TextSolution;
  rubric: RubricItem[];
  points: number;
  source_refs: string[];
}

const MAX_POINTS = 30;
const text = (s: string | null | undefined) => (s ?? '').replace(/\s+$/g, '').trim();

/**
 * Step 5: rejects an exercise with missing fields or a source page that does not exist. Returns
 * the exercise in the stored form, or the reason it was rejected.
 */
export function validateWritten(
  written: WrittenExercise,
  allowed: { refs: string[]; topicIds: string[]; types: ExerciseType[] | null },
): CheckedFields | { rejected: string } {
  const title = text(written.title).split('\n')[0]!.trim();
  const task = text(written.task);
  if (!title || !task) return { rejected: 'no title or task' };
  if (allowed.types && !allowed.types.includes(written.type)) return { rejected: 'type not asked for' };
  const refs = [...new Set(written.source_pages)].filter((r) => allowed.refs.includes(r));
  if (refs.length === 0) return { rejected: 'no source page' };
  const rubric = written.rubric
    .map((r) => ({ points: Math.round(r.points), criterion: text(r.criterion) }))
    .filter((r) => r.criterion && r.points > 0);
  const points = rubric.reduce((sum, r) => sum + r.points, 0);
  if (rubric.length === 0 || rubric.length !== written.rubric.length || points > MAX_POINTS) return { rejected: 'rubric' };
  const topic_id = written.topic_id && allowed.topicIds.includes(written.topic_id) ? written.topic_id : null;
  const base = { type: written.type, topic_id, prompt: `${title}\n${task}`, rubric, points, source_refs: refs };
  const explanation = text(written.explanation);

  switch (written.type) {
    case 'multiple_choice': {
      const options = (written.options ?? []).map(text);
      const correct = written.correct_option;
      if (options.length < 3 || options.length > 6 || options.some((o) => !o)) return { rejected: 'options' };
      if (new Set(options).size !== options.length) return { rejected: 'options repeat' };
      if (correct === null || correct < 0 || correct >= options.length) return { rejected: 'correct option' };
      return { ...base, options, solution: { correct, explanation } };
    }
    case 'numeric': {
      if (written.value === null || !Number.isFinite(written.value)) return { rejected: 'value' };
      const tolerance = Math.abs(written.tolerance ?? 0);
      return { ...base, options: null, solution: { value: written.value, tolerance, unit: text(written.unit) || null, explanation } };
    }
    case 'open_text':
    case 'code': {
      const answer = text(written.model_answer);
      if (!answer) return { rejected: 'model answer' };
      const language = written.type === 'code' ? text(written.language) || null : null;
      return { ...base, options: null, solution: { answer, explanation, language } };
    }
  }
}

/** Steps 6 and 7: whether the second call agrees with the exercise. */
export function passesCheck(exercise: CheckedFields, result: CheckResult | undefined): boolean {
  if (!result || !result.answerable_from_pages) return false;
  if (exercise.type === 'multiple_choice') return result.chosen_option === (exercise.solution as MultipleChoiceSolution).correct;
  if (exercise.type === 'numeric') {
    const solution = exercise.solution as NumericSolution;
    return result.value !== null && numberMatches(result.value, solution.value, solution.tolerance);
  }
  return result.solution_correct === true && result.rubric_fits === true;
}

/**
 * E5: the AI's grade as stored. Points stay within each criterion's maximum, and a quote is kept
 * only if it is really in the answer (SPEC, Grading rules: it quotes the part that earned them).
 */
export function gradeFeedback(grade: GradeFromAi, rubric: RubricItem[], answerText: string): { score: number | null; feedback: AttemptFeedback } {
  const read = grade.readable ? (answerText.trim() ? answerText : grade.transcript) : '';
  const criteria = rubric.map((item, index) => {
    const given = grade.criteria.find((c) => c.index === index);
    const points = grade.readable && given ? Math.min(item.points, Math.max(0, Math.round(given.points * 2) / 2)) : 0;
    const quote = given && read && findQuote(read, given.quote) ? given.quote.trim() : '';
    return { criterion: item.criterion, points, max: item.points, quote, comment: given?.comment.trim() ?? '' };
  });
  const feedback: AttemptFeedback = {
    summary: grade.summary.trim().slice(0, 120),
    criteria,
    unreadable: !grade.readable,
    unsure: grade.unsure,
    error: null,
  };
  return { score: grade.readable ? criteria.reduce((sum, c) => sum + c.points, 0) : null, feedback };
}
