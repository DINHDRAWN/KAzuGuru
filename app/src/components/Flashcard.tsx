import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { Exercise, FlashcardSolution } from '@kazuguru/shared';
import { answerFlashcard } from '../db/flashcards.ts';
import { useSourcePages } from '../db/hooks.ts';
import { ChevronIcon, FileIcon, RetryIcon } from './Icons.tsx';

/**
 * E2, S7 (screens 40, 41): a flashcard. The term on lined paper; "Turn card" shows the definition
 * and its source; the user grades it: "Knew it" counts as 100%, "Not yet" as 0%. Works offline.
 */
export function Flashcard(props: { exercise: Exercise; answered: boolean; onGraded: (attemptId: string) => void; onNext: () => void }) {
  const { exercise } = props;
  const solution = exercise.solution as FlashcardSolution;
  const [turned, setTurned] = useState(props.answered);
  const [busy, setBusy] = useState(false);

  async function grade(knew: boolean) {
    if (busy) return;
    setBusy(true);
    props.onGraded(await answerFlashcard(exercise, knew));
  }

  return (
    <>
      <main className="screen-main practice-main flashcard-main">
        <p className="subtitle">
          {solution.summary_title} · {solution.section}
        </p>
        {/*
          Turning flips the card around its vertical axis, like paper (DESIGN.md, Patterns); with
          reduced motion it changes at once. The back only exists once the card is turned, so the
          definition cannot be read or reached by a screen reader before.
        */}
        <section className={turned ? 'flashcard-turn flashcard-turned' : 'flashcard-turn'} aria-label="Flashcard" aria-live="polite">
          <div className="flashcard-card">
            <div className="paper flashcard" aria-hidden={turned || undefined} inert={turned || undefined}>
              <h1 className="flashcard-term">{exercise.prompt}</h1>
            </div>
            {turned && (
              <div className="paper flashcard flashcard-back">
                <h1 className="flashcard-term-small">{exercise.prompt}</h1>
                <p className="flashcard-definition">{solution.definition}</p>
              </div>
            )}
          </div>
        </section>
        {turned && <FlashcardSource exercise={exercise} />}
      </main>
      <footer className="screen-footer">
        {!turned ? (
          <>
            <p className="note">Say the definition to yourself, then turn the card.</p>
            <button type="button" className="btn btn-primary" onClick={() => setTurned(true)}>
              <RetryIcon />
              Turn card
            </button>
          </>
        ) : props.answered ? (
          <button type="button" className="btn btn-primary" onClick={props.onNext}>
            Next card
          </button>
        ) : (
          <>
            <div className="flashcard-grades">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void grade(false)}>
                Not yet
              </button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void grade(true)}>
                Knew it
              </button>
            </div>
            <p className="note flashcard-note">“Not yet” shows the card again tomorrow.</p>
          </>
        )}
      </footer>
    </>
  );
}

/** "Slides 2.pdf, page 9": the page the definition comes from. */
function FlashcardSource({ exercise }: { exercise: Exercise }) {
  const pages = useSourcePages(exercise.source_page_ids);
  const location = useLocation();
  const source = pages?.[0];
  if (!source) return null;
  return (
    <Link
      to={`/courses/${exercise.course_id}/materials/${source.page.material_id}/pages/${source.page.page_number}`}
      state={{ back: { to: location.pathname + location.search, label: 'Back to the card' } }}
      className="flashcard-source"
    >
      <FileIcon />
      <span>
        {source.material?.name ?? 'Source'}, page {source.page.page_number}
      </span>
      <ChevronIcon />
    </Link>
  );
}
