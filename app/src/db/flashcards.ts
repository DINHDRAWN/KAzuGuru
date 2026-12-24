import { NAME_MAX_LENGTH, newId, type Exercise, type ExerciseSet, type FlashcardSolution, type Summary } from '@kazuguru/shared';
import { changeTime, db, recordChange, stamps } from './db.ts';
import { shownSources } from './messages.ts';
import { sameTerm } from '../lib/terms.ts';

/**
 * Flashcards (E2, S7): made on this device from a summary's terms, with one tap and without AI or
 * the server, so they also work offline. They form a set with from_summary_id, and are practised
 * and repeated like every other exercise (R2).
 */

/** E11: "Flashcards: <summary>", short enough for a name. */
export function flashcardTitle(summaryTitle: string): string {
  return `Flashcards: ${summaryTitle}`.slice(0, NAME_MAX_LENGTH).trim();
}

/** The flashcard set of a summary, if it has one. */
export async function flashcardSet(summaryId: string): Promise<ExerciseSet | undefined> {
  return db.exercise_sets.filter((s) => s.from_summary_id === summaryId && s.deleted_at === null).first();
}

/**
 * S7: the summary's terms become flashcards. A term with a source that may be shown becomes one
 * card; a second tap after the summary has grown adds only the new terms. Returns the set's id.
 */
export async function makeFlashcards(summary: Summary): Promise<string> {
  const sources = new Map((await shownSources(summary)).map((s) => [s.number, s]));
  const cards = summary.sections.flatMap((section) =>
    section.entries.flatMap((entry) => {
      const source = entry.sources.map((n) => sources.get(n)).find((s) => s !== undefined);
      return entry.term && source ? [{ term: entry.term, definition: entry.text, section: section.heading, source }] : [];
    }),
  );

  const existing = await flashcardSet(summary.id);
  const setId = existing?.id ?? newId();
  const have = existing ? (await db.exercises.where('set_id').equals(setId).toArray()).filter((e) => e.deleted_at === null) : [];
  const fresh = cards.filter((card) => !have.some((e) => sameTerm(e.prompt, card.term)));
  // A page's first topic, so the card counts for that topic (R3); none if the page has none.
  const pages = await db.pages.bulkGet(fresh.map((c) => c.source.page_id));

  await db.transaction('rw', [db.exercise_sets, db.exercises, db.outbox], async () => {
    const { now, stamp } = changeTime();
    if (!existing) {
      const fields = {
        created_at: now,
        course_id: summary.course_id,
        kind: 'practice' as const,
        duration_minutes: null,
        total_points: null,
        topic_ids: [],
        material_ids: summary.material_ids,
        types: [],
        difficulty: 'exam' as const,
        count: Math.max(1, cards.length),
        from_message_id: null,
        from_summary_id: summary.id,
        // E11: named after its summary in the course's list of sets.
        title: flashcardTitle(summary.title),
      };
      await db.exercise_sets.add({
        id: setId,
        user_id: null,
        ...fields,
        stop_at: null,
        retry_at: null,
        // Complete as it is: nothing is written by the server.
        status: 'done',
        files_read: true,
        written: cards.length,
        checked: cards.length,
        ready: cards.length,
        error: null,
        updated_at: now,
        deleted_at: null,
        field_times: stamps(Object.keys(fields), stamp),
      });
      await recordChange('exercise_sets', setId, 'create', fields, now);
    }
    for (const [i, card] of fresh.entries()) {
      const id = newId();
      const solution: FlashcardSolution = {
        definition: card.definition,
        explanation: '',
        summary_title: summary.title,
        section: card.section,
        quote: card.source.quote,
      };
      const fields = {
        // In the order of the summary.
        created_at: new Date(Date.parse(now) + i).toISOString(),
        course_id: summary.course_id,
        set_id: setId,
        topic_id: pages[i]?.topic_ids[0] ?? null,
        type: 'flashcard' as const,
        difficulty: 'exam' as const,
        prompt: card.term,
        options: null,
        solution,
        rubric: [{ points: 1 as const, criterion: 'Knew the definition' }],
        points: 1 as const,
        source_page_ids: [card.source.page_id],
        status: 'ready' as const,
      };
      await db.exercises.add({
        id,
        user_id: null,
        ...fields,
        updated_at: now,
        deleted_at: null,
        field_times: stamps(Object.keys(fields), stamp),
      } satisfies Exercise);
      await recordChange('exercises', id, 'create', fields, now);
    }
  });
  return setId;
}

/** E2: "Knew it" counts as 100%, "Not yet" as 0%. Graded by the user, so on this device. */
export async function answerFlashcard(exercise: Exercise, knew: boolean): Promise<string> {
  const id = newId();
  await db.transaction('rw', db.attempts, db.outbox, async () => {
    const { now, stamp } = changeTime();
    const fields = {
      created_at: now,
      exercise_id: exercise.id,
      course_id: exercise.course_id,
      exam_run_id: null,
      answer: { knew },
      has_photo: false,
      grading_status: 'self_graded' as const,
      max_points: exercise.points,
      self_score: knew ? exercise.points : 0,
    };
    await db.attempts.add({
      id,
      user_id: null,
      ai_score: null,
      override_score: null,
      feedback: null,
      ...fields,
      updated_at: now,
      deleted_at: null,
      field_times: stamps(Object.keys(fields), stamp),
    });
    await recordChange('attempts', id, 'create', fields, now);
  });
  return id;
}
