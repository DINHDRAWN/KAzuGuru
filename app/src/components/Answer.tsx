import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Material, Message } from '@kazuguru/shared';
import { useShownSources } from '../db/hooks.ts';
import { setSaved } from '../db/messages.ts';
import { createSet } from '../db/exercises.ts';
import { useServerState } from '../sync/hooks.ts';
import { CheckIcon, ChevronIcon, ExportIcon, FlagIcon, PlusIcon } from './Icons.tsx';
import { ExportSheet } from './ExportSheet.tsx';
import { answerExport } from '../db/exports.ts';
import { LATER, LaterNote, useLaterNote } from './Later.tsx';

/** A question as the user asked it. */
export function QuestionBubble({ text }: { text: string }) {
  return <div className="ask-question">{text}</div>;
}

/** The parts of an answer's text: plain text and source numbers ("… together [1]."). */
function parts(text: string): (string | number)[] {
  return text.split(/(\[\d+\])/).flatMap((part): (string | number)[] => {
    const marker = /^\[(\d+)\]$/.exec(part);
    if (marker) return [Number(marker[1])];
    return part ? [part] : [];
  });
}

/** Where a source opens: its page with the passage highlighted (A3). */
export function sourcePath(answer: Message, number: number, from: 'ask' | 'saved'): string {
  return `/courses/${answer.course_id}/answers/${answer.id}/sources/${number}?from=${from}`;
}

/**
 * An answer (A2, A5): the text with a numbered source after every statement, the sources with
 * file, page and quote, and what can be done with it. Only sources whose quote is found on their
 * page are shown (rule 4). The text is shown as text, never as HTML.
 */
export function AnswerBlock(props: {
  answer: Message;
  question: Message | undefined;
  materials: Material[];
  from: 'ask' | 'saved';
  onSearchAll?: (question: Message) => void;
  onTryAgain?: (question: Message) => void;
}) {
  const { answer, question, materials } = props;
  const sources = useShownSources(answer);
  const [selected, setSelected] = useState<number | null>(null);
  const [note, showNote] = useLaterNote();
  const [exporting, setExporting] = useState(false);
  const server = useServerState();
  const navigate = useNavigate();

  /** A8: one exercise, made from this answer's sources. */
  async function makeExercise() {
    if (server?.status === 'away') return showNote(LATER.createNeedsServer);
    const id = await createSet({
      courseId: answer.course_id,
      topicIds: [],
      materialIds: answer.material_ids,
      types: [],
      difficulty: 'exam',
      count: 1,
      fromMessageId: answer.id,
    });
    navigate(`/courses/${answer.course_id}/sets/${id}`);
  }

  if (answer.outcome === 'failed') {
    return (
      <div className="ask-answer">
        <p className="error-text" role="alert">
          {answer.text || 'The question could not be answered.'}
        </p>
        {question && props.onTryAgain && (
          <button type="button" className="btn btn-secondary" onClick={() => props.onTryAgain!(question)}>
            Try again
          </button>
        )}
      </div>
    );
  }

  if (answer.outcome === 'not_answered' || (sources && sources.length === 0 && answer.sources.length > 0)) {
    return <NotAnswered answer={answer} question={question} materials={materials} onSearchAll={props.onSearchAll} />;
  }
  if (!sources) return null;

  const shown = new Set(sources.map((s) => s.number));
  const text: ReactNode[] = parts(answer.text).map((part, i) => {
    if (typeof part === 'string') return part;
    if (!shown.has(part)) return null;
    return (
      <button
        key={i}
        type="button"
        className="source-chip"
        aria-label={`Source ${part}`}
        aria-pressed={selected === part}
        onClick={() => setSelected(part)}
      >
        {part}
      </button>
    );
  });

  return (
    <div className="ask-answer">
      <p className="answer-text">{text}</p>
      <section className="section" aria-label="Sources for this answer">
        <h2 className="answer-heading">Sources for this answer</h2>
        <ol className="card plain-list">
          {sources.map((source) => (
            <li key={source.number} className="source-row" aria-current={selected === source.number ? 'true' : undefined}>
              <Link to={sourcePath(answer, source.number, props.from)} className="source-link">
                <span className="source-number">{source.number}</span>
                <span className="source-main">
                  <span className="source-place">
                    {source.material?.name ?? 'A page not on this device yet'}
                    {source.pageNumber !== null && `, page ${source.pageNumber}`}
                  </span>
                  <span className="source-quote">“{source.quote}”</span>
                </span>
                <ChevronIcon />
              </Link>
            </li>
          ))}
        </ol>
      </section>
      <div className="answer-actions">
        <button type="button" className="btn btn-secondary" aria-describedby={`note-${answer.id}`} onClick={() => void makeExercise()}>
          <PlusIcon />
          Make exercise
        </button>
        <button type="button" className="btn btn-secondary" aria-pressed={answer.saved} onClick={() => void setSaved(answer.id, !answer.saved)}>
          {answer.saved ? <CheckIcon /> : <FlagIcon />}
          {answer.saved ? 'Saved' : 'Save answer'}
        </button>
        <button type="button" className="btn btn-secondary export-button" aria-label="Export answer" aria-haspopup="dialog" onClick={() => setExporting(true)}>
          <ExportIcon />
        </button>
      </div>
      <LaterNote note={note} id={`note-${answer.id}`} />
      <ExportSheet
        open={exporting}
        onClose={() => setExporting(false)}
        subtitle="This answer, with its sources"
        doc={() => answerExport(answer, question)}
      />
    </div>
  );
}

/** A5: the files do not answer the question; where KAzuGuru looked, and what can be done. */
function NotAnswered(props: {
  answer: Message;
  question: Message | undefined;
  materials: Material[];
  onSearchAll?: (question: Message) => void;
}) {
  const { answer, question, materials } = props;
  const searched = new Set(answer.material_ids);
  const files = [...materials].sort((a, b) => Number(searched.has(b.id)) - Number(searched.has(a.id)));
  const unticked = materials.filter((m) => !searched.has(m.id));
  return (
    <div className="ask-answer">
      <div className="not-answered">
        <h2 className="not-answered-title">Your files do not answer this</h2>
        <p>KAzuGuru does not guess. It found nothing about {answer.text || 'this'} in the files you ticked.</p>
      </div>
      <section className="section" aria-labelledby={`looked-${answer.id}`}>
        <h2 id={`looked-${answer.id}`} className="answer-heading">
          Where it looked
        </h2>
        <ul className="card plain-list">
          {files.map((file) => (
            <li key={file.id} className="looked-row">
              <span className="looked-name">
                <span className="looked-file">{file.name}</span>
                {!searched.has(file.id) && <span className="subtitle">Not ticked</span>}
              </span>
              <span className="looked-mark">
                {searched.has(file.id) ? <CheckIcon /> : '–'}
                <span className="visually-hidden">{searched.has(file.id) ? 'searched' : 'not searched'}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="section">
        {question && props.onSearchAll && unticked.length > 0 && (
          <button type="button" className="btn btn-primary" onClick={() => props.onSearchAll!(question)}>
            Search all {materials.length} files
          </button>
        )}
        <Link to={`/courses/${answer.course_id}/material/new`} className="btn btn-secondary">
          <PlusIcon />
          Add material
        </Link>
      </div>
    </div>
  );
}
