import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  countingScore,
  parseNumber,
  type Attempt,
  type AttemptAnswer,
  type Exercise,
  type MultipleChoiceSolution,
  type NumericSolution,
  type TextSolution,
} from '@kazuguru/shared';
import { ChevronIcon, CloseIcon, FileIcon, FlagIcon } from '../components/Icons.tsx';
import { answerExercise, overrideScore, practiceOrder, reportExercise, selfGrade } from '../db/exercises.ts';
import { useAttempt, useCourse, useExercise, usePhoto, useSourcePages, useTopics } from '../db/hooks.ts';
import { useServerState } from '../sync/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** A practice session: its order and the attempt of each exercise, kept while the app is closed. */
interface Session {
  ids: string[];
  attempts: Record<string, string>;
}

function sessionKey(courseId: string, setId: string | null) {
  return `kazuguru-practice:${courseId}:${setId ?? 'all'}`;
}

function loadSession(key: string): Session | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function saveSession(key: string, session: Session) {
  try {
    localStorage.setItem(key, JSON.stringify(session));
  } catch {
    // Without storage the session lasts until the page is closed.
  }
}

const LETTERS = 'ABCDEF';
const pointsText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const title = (exercise: Exercise) => exercise.prompt.split('\n')[0]!;
const task = (exercise: Exercise) => exercise.prompt.split('\n').slice(1).join('\n').trim();

/** E2, E4–E8 (screens 26–31): one exercise at a time; then its grade, solution and source. */
export function Practice() {
  const { courseId } = useParams();
  const [params, setParams] = useSearchParams();
  const setId = params.get('set');
  const n = Math.max(1, Number(params.get('n')) || 1);
  const course = useCourse(courseId);
  const navigate = useNavigate();
  const key = sessionKey(courseId ?? '', setId);
  const [session, setSession] = useState<Session | null>(() => loadSession(key));

  useEffect(() => {
    if (session || !courseId) return;
    void practiceOrder(courseId, setId).then((ids) => {
      const next = { ids, attempts: {} };
      saveSession(key, next);
      setSession(next);
    });
  }, [session, courseId, setId, key]);

  const exerciseId = session?.ids[n - 1];
  const exercise = useExercise(exerciseId);

  if (course === undefined || !session || (exerciseId && exercise === undefined)) return null;
  if (course === null) return <CourseNotFound />;

  const total = session.ids.length;
  const close = `/courses/${course.id}`;
  const go = (index: number) => setParams((p) => ({ ...Object.fromEntries(p), n: String(index) }), { replace: true });

  if (total === 0) {
    return (
      <PracticeFrame close={close} progress={0} label="0/0">
        <h1 className="exercise-title">Nothing to practise yet</h1>
        <p>Create exercises for this course first.</p>
        <Link to={`/courses/${course.id}/create`} className="btn btn-primary">
          Create exercises
        </Link>
      </PracticeFrame>
    );
  }

  if (n > total || !exercise) {
    return (
      <Finished
        close={close}
        session={session}
        again={() => {
          localStorage.removeItem(key);
          setSession(null);
          go(1);
        }}
        onBack={() => {
          localStorage.removeItem(key);
          navigate(close);
        }}
      />
    );
  }

  const attemptId = session.attempts[exercise.id];
  const onAnswered = (id: string) => {
    const next = { ...session, attempts: { ...session.attempts, [exercise.id]: id } };
    saveSession(key, next);
    setSession(next);
  };

  return (
    <PracticeFrame close={close} progress={(n - 1) / total} label={`${n}/${total}`}>
      {attemptId ? (
        <Result exercise={exercise} attemptId={attemptId} onNext={() => go(n + 1)} last={n === total} />
      ) : (
        <Question key={exercise.id} exercise={exercise} onAnswered={onAnswered} />
      )}
    </PracticeFrame>
  );
}

function PracticeFrame(props: { close: string; progress: number; label: string; children: React.ReactNode }) {
  useEffect(() => {
    document.title = 'Practice · KAzuGuru';
  }, []);
  return (
    <div className="screen">
      <header className="practice-header">
        <Link to={props.close} className="icon-link" aria-label="Close practice">
          <CloseIcon />
        </Link>
        <div className="practice-bar" aria-hidden="true">
          <div style={{ width: `${Math.round(props.progress * 100)}%` }} />
        </div>
        <span className="practice-count" aria-label={`Exercise ${props.label.replace('/', ' of ')}`}>
          {props.label}
        </span>
      </header>
      {props.children}
    </div>
  );
}

function ExerciseHead({ exercise }: { exercise: Exercise }) {
  const topics = useTopics(exercise.course_id);
  const topic = topics?.find((t) => t.id === exercise.topic_id)?.name ?? 'Whole course';
  return (
    <div className="exercise-meta">
      <span className="subtitle">{topic}</span>
      <span className="exercise-points">
        {pointsText(exercise.points)} {exercise.points === 1 ? 'point' : 'points'}
      </span>
    </div>
  );
}

function Question({ exercise, onAnswered }: { exercise: Exercise; onAnswered: (attemptId: string) => void }) {
  const [choice, setChoice] = useState<number | null>(null);
  const [value, setValue] = useState('');
  const [working, setWorking] = useState('');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const photoInput = useRef<HTMLInputElement>(null);
  const problemId = useId();
  const unit = exercise.type === 'numeric' ? (exercise.solution as NumericSolution).unit : null;
  const language = exercise.type === 'code' ? (exercise.solution as TextSolution).language : null;

  async function check() {
    setProblem('');
    let answer: AttemptAnswer;
    if (exercise.type === 'multiple_choice') {
      if (choice === null) return setProblem('Choose an answer first.');
      answer = { choice };
    } else if (exercise.type === 'numeric') {
      const parsed = parseNumber(value);
      if (parsed === null) return setProblem('Write the result as a number, for example 2.5.');
      answer = { value: parsed, working };
    } else if (exercise.type === 'code') {
      if (!text.trim()) return setProblem('Write your code first.');
      answer = { code: text };
    } else {
      if (!text.trim() && !photo) return setProblem('Write your answer, or take a photo of it.');
      answer = { text };
    }
    onAnswered(await answerExercise(exercise, answer, photo));
  }

  return (
    <>
      <main className="screen-main practice-main">
        <ExerciseHead exercise={exercise} />
        <h1 className="exercise-title">{title(exercise)}</h1>
        {task(exercise) && <p className="exercise-task">{task(exercise)}</p>}

        {exercise.type === 'multiple_choice' && (
          <div className="options" role="group" aria-label="Answers">
            {exercise.options!.map((option, i) => (
              <button key={i} type="button" className="option" aria-pressed={choice === i} onClick={() => setChoice(i)}>
                <span className="option-letter">{LETTERS[i]}</span>
                <span>{option}</span>
              </button>
            ))}
          </div>
        )}

        {exercise.type === 'numeric' && (
          <>
            <label className="field">
              <span className="field-label">Result</span>
              <span className="result-row">
                <input className="input result-input" inputMode="decimal" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
                {unit && <span className="result-unit">{unit}</span>}
              </span>
            </label>
            <label className="field">
              <span className="field-label">Working, not graded</span>
              <textarea className="paper-input mono-input" rows={6} value={working} onChange={(e) => setWorking(e.target.value)} />
            </label>
          </>
        )}

        {exercise.type === 'open_text' && (
          <label className="field field-grow">
            <span className="field-label">Your answer</span>
            <textarea className="paper-input" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
        )}

        {exercise.type === 'code' && <CodeEditor value={text} onChange={setText} label={language ? `Your code (${language})` : 'Your code'} />}

        {photo && <PhotoPreview photo={photo} onRemove={() => setPhoto(null)} />}
      </main>
      <footer className="screen-footer">
        {exercise.type === 'code' && <p className="note">The AI reads your code but does not run it.</p>}
        <div className="footer-row">
          {exercise.type === 'open_text' && (
            <>
              <input
                ref={photoInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="visually-hidden"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
              />
              <button type="button" className="btn btn-secondary" onClick={() => photoInput.current?.click()}>
                <CameraIcon />
                Photo
              </button>
            </>
          )}
          <button type="button" className="btn btn-primary footer-grow" aria-describedby={problemId} onClick={() => void check()}>
            Check answer
          </button>
        </div>
        <p id={problemId} className="note error-text" role="status">
          {problem}
        </p>
      </footer>
    </>
  );
}

const CameraIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

function PhotoPreview({ photo, onRemove }: { photo: Blob; onRemove?: () => void }) {
  const url = useMemo(() => URL.createObjectURL(photo), [photo]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="photo-preview">
      <img src={url} alt="Photo of your handwritten answer" />
      {onRemove && (
        <button type="button" className="btn btn-text" onClick={onRemove}>
          Remove photo
        </button>
      )}
    </div>
  );
}

const KEYS: [string, string][] = [
  ['Tab', '    '],
  ['(', '('],
  [')', ')'],
  ['[', '['],
  [']', ']'],
  [':', ':'],
  ['=', '='],
];

/** Code with line numbers and a row of keys that are hard to reach on a phone (DESIGN.md). */
function CodeEditor(props: { value: string; onChange: (v: string) => void; label: string }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const lines = Math.max(8, props.value.split('\n').length);

  function insert(text: string) {
    const el = area.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const next = props.value.slice(0, start) + text + props.value.slice(end);
    props.onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  }

  return (
    <div className="field field-grow">
      <label htmlFor={id} className="field-label">
        {props.label}
      </label>
      <div className="code-editor">
        <div className="code-lines" aria-hidden="true">
          {Array.from({ length: lines }, (_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
        <textarea
          id={id}
          ref={area}
          className="code-input"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={lines}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && !e.shiftKey) {
              e.preventDefault();
              insert('    ');
            }
          }}
        />
      </div>
      <div className="key-row" role="group" aria-label="Insert characters">
        {KEYS.map(([label, text]) => (
          <button key={label} type="button" className="key" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(text)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Result(props: { exercise: Exercise; attemptId: string; onNext: () => void; last: boolean }) {
  const { exercise } = props;
  const attempt = useAttempt(props.attemptId);
  const photo = usePhoto(props.attemptId);
  const server = useServerState();
  const [showSolution, setShowSolution] = useState(false);
  const [sheet, setSheet] = useState<'points' | 'report' | null>(null);
  const [gradeMyself, setGradeMyself] = useState(false);

  if (!attempt) return null;
  const score = countingScore(attempt);
  const full = score !== null && score >= exercise.points;
  const open = exercise.type === 'open_text' || exercise.type === 'code';
  const graded = attempt.grading_status === 'graded_by_ai' && attempt.feedback && !attempt.feedback.unreadable;
  const waiting = open && attempt.ai_score === null && !graded;
  const needsOwnPoints = waiting && attempt.self_score === null && (server?.status === 'away' || Boolean(attempt.feedback?.error) || attempt.feedback?.unreadable || gradeMyself);

  let heading: string;
  if (exercise.type === 'multiple_choice' || exercise.type === 'numeric') heading = full ? 'Correct' : 'Not quite';
  else if (graded) heading = attempt.feedback!.summary || 'Graded';
  else if (attempt.feedback?.unreadable) heading = 'The AI could not read your photo';
  else if (attempt.self_score !== null && attempt.override_score === null) heading = 'Graded by you';
  else if (attempt.override_score !== null) heading = 'Points set by you';
  else heading = server?.status === 'away' ? 'Compare with the model solution' : 'Grading your answer…';

  return (
    <>
      <main className="screen-main practice-main">
        <div className="result-head">
          <div>
            <h1 className="exercise-title">{heading}</h1>
            {exercise.type !== 'multiple_choice' && exercise.type !== 'numeric' && <span className="subtitle">{title(exercise)}</span>}
          </div>
          {score !== null && (
            <span className={full ? 'result-points' : 'result-points result-points-low'} aria-label={`${pointsText(score)} of ${pointsText(exercise.points)} points`}>
              {pointsText(score)}/{pointsText(exercise.points)}
            </span>
          )}
        </div>

        {exercise.type === 'multiple_choice' && <ChoiceResult exercise={exercise} attempt={attempt} />}
        {exercise.type === 'numeric' && <NumberResult exercise={exercise} attempt={attempt} />}
        {open && photo && <PhotoPreview photo={photo} />}
        {open && !photo && <AnswerShown attempt={attempt} />}

        {graded && <Criteria attempt={attempt} />}
        {graded && attempt.feedback!.unsure && <p className="note">The AI is not sure about this grade. Check it, and change the points if needed.</p>}
        {graded && exercise.type === 'open_text' && <p className="note">Graded on your reasoning, not on your opinion.</p>}
        {waiting && !needsOwnPoints && attempt.self_score === null && (
          <div className="section">
            <p className="note" role="status">
              The AI grades your answer against the points scheme. It arrives here by itself.
            </p>
            <button type="button" className="btn btn-text" onClick={() => setGradeMyself(true)}>
              Give yourself points instead
            </button>
          </div>
        )}
        {waiting && attempt.feedback?.error && <p className="error-text">{attempt.feedback.error}</p>}
        {waiting && attempt.self_score !== null && (
          <p className="note">The AI grade follows when your mini PC is reachable, and then counts, unless you set the points by hand.</p>
        )}
        {needsOwnPoints && <SelfGrade exercise={exercise} attemptId={attempt.id} />}

        <div className="result-links">
          <div className="solution-row">
            <span className="answer-heading">Model solution</span>
            <button type="button" className="btn-link" aria-expanded={showSolution || needsOwnPoints} onClick={() => setShowSolution(!showSolution)}>
              {showSolution || needsOwnPoints ? 'Hide' : 'Show'}
            </button>
          </div>
          {(showSolution || needsOwnPoints) && <Solution exercise={exercise} />}
          <Sources exercise={exercise} />
        </div>

        <div className="result-actions">
          <button type="button" className="btn-link" onClick={() => setSheet('points')}>
            Change points
          </button>
          <button type="button" className="btn-link" onClick={() => setSheet('report')} disabled={exercise.status === 'reported'}>
            <FlagIcon />
            {exercise.status === 'reported' ? 'Reported as wrong' : 'Report as wrong'}
          </button>
        </div>
      </main>
      <footer className="screen-footer">
        <button type="button" className="btn btn-primary" onClick={props.onNext}>
          {props.last ? 'Finish' : 'Next exercise'}
        </button>
      </footer>
      {sheet === 'points' && <PointsSheet attempt={attempt} max={exercise.points} onClose={() => setSheet(null)} />}
      {sheet === 'report' && <ReportSheet exercise={exercise} onClose={() => setSheet(null)} />}
    </>
  );
}

function ChoiceResult({ exercise, attempt }: { exercise: Exercise; attempt: Attempt }) {
  const correct = (exercise.solution as MultipleChoiceSolution).correct;
  const chosen = 'choice' in attempt.answer ? attempt.answer.choice : -1;
  return (
    <>
      <p className="exercise-task strong">{task(exercise) || title(exercise)}</p>
      <ul className="options plain-list" aria-label="Answers">
        {exercise.options!.map((option, i) => {
          const state = i === correct ? 'correct' : i === chosen ? 'wrong' : 'other';
          return (
            <li key={i} className={`option option-${state}`}>
              <span className="option-letter">{LETTERS[i]}</span>
              <span>
                {option}
                {i === correct && <span className="option-label option-label-correct">✓ Correct answer{i === chosen ? ', your answer' : ''}</span>}
                {i === chosen && i !== correct && <span className="option-label option-label-wrong">✕ Your answer</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function NumberResult({ exercise, attempt }: { exercise: Exercise; attempt: Attempt }) {
  const solution = exercise.solution as NumericSolution;
  const given = 'value' in attempt.answer ? attempt.answer.value : null;
  const right = attempt.self_score === exercise.points;
  const unit = solution.unit ? ` ${solution.unit}` : '';
  return (
    <>
      <p className="exercise-task strong">{task(exercise) || title(exercise)}</p>
      <ul className="options plain-list">
        <li className={right ? 'option option-correct' : 'option option-wrong'}>
          <span className="mono">
            {given ?? '–'}
            {unit}
          </span>
          <span className={right ? 'option-label option-label-correct' : 'option-label option-label-wrong'}>
            {right ? '✓ Your result, correct' : '✕ Your result'}
          </span>
        </li>
        {!right && (
          <li className="option option-correct">
            <span className="mono">
              {solution.value}
              {unit}
            </span>
            <span className="option-label option-label-correct">✓ Correct result</span>
          </li>
        )}
      </ul>
    </>
  );
}

function AnswerShown({ attempt }: { attempt: Attempt }) {
  const text = 'text' in attempt.answer ? attempt.answer.text : 'code' in attempt.answer ? attempt.answer.code : '';
  if (!text) return null;
  return (
    <details className="your-answer">
      <summary>Your answer</summary>
      <pre className={'code' in attempt.answer ? 'answer-code' : 'answer-text-block'}>{text}</pre>
    </details>
  );
}

function Criteria({ attempt }: { attempt: Attempt }) {
  return (
    <ul className="card plain-list" aria-label="Points per criterion">
      {attempt.feedback!.criteria.map((c, i) => (
        <li key={i} className="looked-row">
          <span className="looked-name">
            <span className="looked-file">{c.criterion}</span>
            <span className="subtitle">{c.quote ? `“${c.quote}”${c.comment ? ` ${c.comment}` : ''}` : c.comment}</span>
          </span>
          <span className={c.points >= c.max ? 'looked-mark mono step-count' : 'looked-mark mono step-count low'}>
            {pointsText(c.points)}/{pointsText(c.max)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Offline, or without an AI grade: the user compares with the model solution and gives points. */
function SelfGrade({ exercise, attemptId }: { exercise: Exercise; attemptId: string }) {
  const [points, setPoints] = useState<number[]>(() => exercise.rubric.map(() => 0));
  const total = points.reduce((a, b) => a + b, 0);
  return (
    <section className="section" aria-labelledby="self-grade">
      <h2 id="self-grade" className="answer-heading">
        Your points
      </h2>
      <ul className="card plain-list">
        {exercise.rubric.map((item, i) => (
          <li key={i} className="self-row">
            <span className="looked-file">{item.criterion}</span>
            <span className="chips" role="group" aria-label={item.criterion}>
              {Array.from({ length: item.points + 1 }, (_, p) => (
                <button
                  key={p}
                  type="button"
                  className="chip chip-small"
                  aria-pressed={points[i] === p}
                  onClick={() => setPoints(points.map((x, j) => (j === i ? p : x)))}
                >
                  {p}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-secondary" onClick={() => void selfGrade(attemptId, total)}>
        Save {pointsText(total)} of {pointsText(exercise.points)} points
      </button>
    </section>
  );
}

function Solution({ exercise }: { exercise: Exercise }) {
  const s = exercise.solution;
  return (
    <div className="solution">
      {exercise.type === 'multiple_choice' && (
        <p>
          <strong>{LETTERS[(s as MultipleChoiceSolution).correct]}</strong>: {exercise.options![(s as MultipleChoiceSolution).correct]}
        </p>
      )}
      {exercise.type === 'numeric' && (
        <p className="mono">
          {(s as NumericSolution).value}
          {(s as NumericSolution).unit ? ` ${(s as NumericSolution).unit}` : ''}
        </p>
      )}
      {(exercise.type === 'open_text' || exercise.type === 'code') && (
        <pre className={exercise.type === 'code' ? 'answer-code' : 'answer-text-block'}>{(s as TextSolution).answer}</pre>
      )}
      {s.explanation && <p className="subtitle">{s.explanation}</p>}
      {(exercise.type === 'open_text' || exercise.type === 'code') && (
        <ul className="rubric">
          {exercise.rubric.map((r, i) => (
            <li key={i}>
              {r.criterion} <span className="mono">({pointsText(r.points)})</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Sources({ exercise }: { exercise: Exercise }) {
  const pages = useSourcePages(exercise.source_page_ids);
  if (!pages?.length) return null;
  return (
    <ul className="plain-list source-pages">
      {pages.map(({ page, material }) => (
        <li key={page.id}>
          <Link to={`/courses/${exercise.course_id}/materials/${page.material_id}/pages/${page.page_number}`} className="source-page-link">
            <FileIcon />
            <span>
              {material?.name.replace(/\.[a-z0-9]+$/i, '') ?? 'Source'}, page {page.page_number}
            </span>
            <ChevronIcon />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Modal(props: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
    >
      <div className="sheet-body">
        <h2 id={titleId} className="sheet-title">
          {props.title}
        </h2>
        {props.children}
      </div>
    </dialog>
  );
}

/** E8: points by hand, which count over every other grade. */
function PointsSheet({ attempt, max, onClose }: { attempt: Attempt; max: number; onClose: () => void }) {
  const [value, setValue] = useState(String(countingScore(attempt) ?? 0));
  const [problem, setProblem] = useState('');
  async function save() {
    const points = parseNumber(value);
    if (points === null || points < 0 || points > max) return setProblem(`Give between 0 and ${pointsText(max)} points.`);
    await overrideScore(attempt.id, points);
    onClose();
  }
  return (
    <Modal title="Change points" onClose={onClose}>
      <p className="sheet-text">Your points count instead of any other grade.</p>
      <label className="field">
        <span className="field-label">Points, out of {pointsText(max)}</span>
        <input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      {problem && <p className="error-text">{problem}</p>}
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" onClick={() => void save()}>
          Save points
        </button>
        {attempt.override_score !== null && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              void overrideScore(attempt.id, null);
              onClose();
            }}
          >
            Use the grade again
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}

/** E7: a wrong exercise leaves practice and statistics. */
function ReportSheet({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  return (
    <Modal title="Report as wrong?" onClose={onClose}>
      <p className="sheet-text">The exercise leaves practice and your statistics, on every device.</p>
      <div className="sheet-actions">
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            void reportExercise(exercise.id);
            onClose();
          }}
        >
          Report as wrong
        </button>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Keep it
        </button>
      </div>
    </Modal>
  );
}

function Finished(props: { close: string; session: Session; again: () => void; onBack: () => void }) {
  const done = Object.keys(props.session.attempts).length;
  return (
    <PracticeFrame close={props.close} progress={1} label={`${props.session.ids.length}/${props.session.ids.length}`}>
      <main className="screen-main practice-main">
        <h1 className="exercise-title">Practice done</h1>
        <p>
          You answered {done} of {props.session.ids.length} {props.session.ids.length === 1 ? 'exercise' : 'exercises'}.
        </p>
      </main>
      <footer className="screen-footer">
        <button type="button" className="btn btn-primary" onClick={props.onBack}>
          Back to the course
        </button>
        <button type="button" className="btn btn-secondary" onClick={props.again}>
          Practise again
        </button>
      </footer>
    </PracticeFrame>
  );
}
