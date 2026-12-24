import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import {
  countingScore,
  parseNumber,
  type Attempt,
  type AttemptAnswer,
  type Exercise,
  type MultipleChoiceSolution,
  type NumericSolution,
  type TextSolution,
  localDay,
} from '@kazuguru/shared';
import { ChevronIcon, CloseIcon, FileIcon } from '../components/Icons.tsx';
import { answerExercise, practiceOrder, selfGrade } from '../db/exercises.ts';
import { dueExercises } from '../db/repetition.ts';
import { useAttempt, useCourse, useExercise, usePhoto, useRoundResults, useSourcePages, useTopics } from '../db/hooks.ts';
import type { RoundRow } from '../db/exercises.ts';
import { comesBackText, roundTotals } from '../lib/practiceRound.ts';
import { useServerState } from '../sync/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';
import { CameraIcon, CodeEditor, PhotoPreview } from '../components/AnswerEditor.tsx';
import { Flashcard } from '../components/Flashcard.tsx';
import { endSession, loadSession, saveSession, sessionKey, type PracticeSession as Session } from '../lib/practiceSession.ts';

const LETTERS = 'ABCDEF';
const pointsText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const title = (exercise: Exercise) => exercise.prompt.split('\n')[0]!;
const task = (exercise: Exercise) => exercise.prompt.split('\n').slice(1).join('\n').trim();

/** E2, E4–E6 (screens 26–31): one exercise at a time; then its grade, solution and source. */
export function Practice() {
  const { courseId } = useParams();
  const [params, setParams] = useSearchParams();
  const setId = params.get('set');
  // "Practise weak topics" after a mock exam: only these topics ("none": the whole course).
  const topics = params.get('topics');
  const topicIds = topics ? topics.split(',') : null;
  // R1: the exercises due today, of this course, or of all courses (Home's Start practice).
  const due = params.get('due') === '1';
  const allCourses = !courseId;
  const n = Math.max(1, Number(params.get('n')) || 1);
  const course = useCourse(courseId);
  const navigate = useNavigate();
  const scope = due ? `due-${localDay(new Date())}` : (setId ?? (topics ? `topics-${topics}` : null));
  const key = sessionKey(courseId ?? 'all-courses', scope);
  const [session, setSession] = useState<Session | null>(() => loadSession(key));

  useEffect(() => {
    if (session) return;
    const order = due
      ? dueExercises(courseId).then((list) => list.map((d) => d.exerciseId))
      : courseId
        ? practiceOrder(courseId, setId, topicIds)
        : Promise.resolve([]);
    void order.then((ids) => {
      const next = { ids, attempts: {} };
      saveSession(key, next);
      setSession(next);
    });
  }, [session, courseId, setId, key, due]);

  const exerciseId = session?.ids[n - 1];
  const exercise = useExercise(exerciseId);

  if ((!allCourses && course === undefined) || !session || (exerciseId && exercise === undefined)) return null;
  if (!allCourses && !course) return <CourseNotFound />;

  const total = session.ids.length;
  // Started on Home (its weakest topics): closing goes back there.
  const close = course && params.get('from') !== 'home' ? `/courses/${course.id}` : '/';
  const go = (index: number) => setParams((p) => ({ ...Object.fromEntries(p), n: String(index) }), { replace: true });

  if (total === 0) {
    return (
      <PracticeFrame close={close} progress={0} label="0/0">
        <main className="screen-main practice-main">
          <h1 className="exercise-title">{due ? 'Nothing is due today' : 'Nothing to practise yet'}</h1>
          <p>{due ? 'Exercises come back here on the day they are due.' : 'Create exercises for this course first.'}</p>
          {course && !due && (
            <Link to={`/courses/${course.id}/create`} className="btn btn-primary">
              Create exercises
            </Link>
          )}
        </main>
      </PracticeFrame>
    );
  }

  if (n > total || !exercise) {
    return (
      <Finished
        close={close}
        session={session}
        again={() => {
          endSession(key);
          setSession(null);
          go(1);
        }}
        missedAgain={(ids) => {
          const next = { ids, attempts: {} };
          saveSession(key, next);
          setSession(next);
          go(1);
        }}
        open={go}
        onBack={() => {
          endSession(key);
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

  if (exercise.type === 'flashcard') {
    // E2, S7: graded by the user at once; then the next card.
    return (
      <PracticeFrame close={close} progress={(n - 1) / total} label={`${n}/${total}`}>
        <Flashcard
          key={exercise.id}
          exercise={exercise}
          answered={Boolean(attemptId)}
          onGraded={(id) => {
            onAnswered(id);
            go(n + 1);
          }}
          onNext={() => go(n + 1)}
        />
      </PracticeFrame>
    );
  }

  return (
    <PracticeFrame close={close} progress={(n - 1) / total} label={`${n}/${total}`}>
      {attemptId ? (
        <Result exercise={exercise} attemptId={attemptId} onNext={() => go(n + 1)} last={n === total} />
      ) : (
        <Question key={exercise.id} exercise={exercise} onAnswered={onAnswered} showCourse={allCourses} />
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

export function ExerciseHead({ exercise, showCourse = false }: { exercise: Exercise; showCourse?: boolean }) {
  const topics = useTopics(exercise.course_id);
  const course = useCourse(showCourse ? exercise.course_id : undefined);
  const topicName = topics?.find((t) => t.id === exercise.topic_id)?.name ?? 'Whole course';
  const topic = showCourse && course ? `${course.name} · ${topicName}` : topicName;
  return (
    <div className="exercise-meta">
      <span className="subtitle">{topic}</span>
      <span className="exercise-points">
        {pointsText(exercise.points)} {exercise.points === 1 ? 'point' : 'points'}
      </span>
    </div>
  );
}

function Question({ exercise, onAnswered, showCourse }: { exercise: Exercise; onAnswered: (attemptId: string) => void; showCourse: boolean }) {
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
        <ExerciseHead exercise={exercise} showCourse={showCourse} />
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

function Result(props: { exercise: Exercise; attemptId: string; onNext: () => void; last: boolean }) {
  const { exercise } = props;
  const attempt = useAttempt(props.attemptId);
  const photo = usePhoto(props.attemptId);
  const server = useServerState();
  const [showSolution, setShowSolution] = useState(false);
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
  else if (attempt.self_score !== null) heading = 'Graded by you';
  else heading = server?.status === 'away' ? 'Compare with the solution' : 'Grading your answer…';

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
        {graded && attempt.feedback!.unsure && <p className="note">The AI is not sure about this grade. Compare your answer with the solution.</p>}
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
          <p className="note">The AI grade follows when your server is reachable, and then counts.</p>
        )}
        {needsOwnPoints && <SelfGrade exercise={exercise} attemptId={attempt.id} />}

        <div className="result-links">
          <div className="solution-row">
            <span className="answer-heading">Solution</span>
            <button type="button" className="btn-link" aria-expanded={showSolution || needsOwnPoints} onClick={() => setShowSolution(!showSolution)}>
              {showSolution || needsOwnPoints ? 'Hide' : 'Show'}
            </button>
          </div>
          {(showSolution || needsOwnPoints) && <Solution exercise={exercise} />}
          <Sources exercise={exercise} />
        </div>

      </main>
      <footer className="screen-footer">
        <button type="button" className="btn btn-primary" onClick={props.onNext}>
          {props.last ? 'Finish' : 'Next exercise'}
        </button>
      </footer>
    </>
  );
}

export function ChoiceResult({ exercise, attempt }: { exercise: Exercise; attempt: Attempt }) {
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

export function NumberResult({ exercise, attempt }: { exercise: Exercise; attempt: Attempt }) {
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

export function AnswerShown({ attempt }: { attempt: Attempt }) {
  const text = 'text' in attempt.answer ? attempt.answer.text : 'code' in attempt.answer ? attempt.answer.code : '';
  if (!text) return null;
  return (
    <details className="your-answer">
      <summary>Your answer</summary>
      <pre className={'code' in attempt.answer ? 'answer-code' : 'answer-text-block'}>{text}</pre>
    </details>
  );
}

export function Criteria({ attempt }: { attempt: Attempt }) {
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

/** Offline, or without an AI grade: the user compares with the solution and gives points. */
export function SelfGrade({ exercise, attemptId }: { exercise: Exercise; attemptId: string }) {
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

export function Solution({ exercise }: { exercise: Exercise }) {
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

export function Sources({ exercise }: { exercise: Exercise }) {
  const pages = useSourcePages(exercise.source_page_ids);
  const location = useLocation();
  const back = { to: location.pathname + location.search, label: 'Back to the exercise' };
  if (!pages?.length) return null;
  return (
    <ul className="plain-list source-pages">
      {pages.map(({ page, material }) => (
        <li key={page.id}>
          <Link
            to={`/courses/${exercise.course_id}/materials/${page.material_id}/pages/${page.page_number}`}
            state={{ back }}
            className="source-page-link"
          >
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

/** An answer's points to the right of the red margin. DESIGN: only a total of 0 uses the correction colour. */
function RoundMargin({ row }: { row: RoundRow }) {
  const text = `${row.points === null ? '–' : pointsText(row.points)}/${pointsText(row.max)}`;
  const tone = row.points === null ? ' row-margin-muted' : row.points === 0 ? ' row-margin-low' : '';
  return <span className={`row-margin${text.length > 5 ? ' row-margin-wide' : ''}${tone}`}>{text}</span>;
}

/** What a row says about an answer of the round. */
function roundComment(row: RoundRow): string {
  if (row.points === null) return 'Waits for grading';
  if (row.exercise.type === 'flashcard') return row.points > 0 ? 'Knew it' : 'Not yet';
  if (row.points >= row.max) return 'All points';
  if (row.points === 0) return 'No points';
  const lost = row.max - row.points;
  return `Lost ${pointsText(lost)} ${lost === 1 ? 'point' : 'points'}`;
}

/**
 * The end of a round: the points, every answer with its points in the margin (tap one to see its
 * solution again), when they come back (R2), and the ones that lost points to practise at once.
 */
function Finished(props: {
  close: string;
  session: Session;
  again: () => void;
  missedAgain: (ids: string[]) => void;
  open: (n: number) => void;
  onBack: () => void;
}) {
  const rows = useRoundResults(props.session.ids, props.session.attempts);
  if (!rows) return null;
  const total = props.session.ids.length;
  const done = Object.keys(props.session.attempts).length;
  const totals = roundTotals(rows);
  const missed = rows.filter((r) => r.points !== null && r.points < r.max);
  const comesBack = comesBackText(
    rows.map((r) => r.due),
    localDay(new Date()),
  );
  const back = (
    <button type="button" className={missed.length > 0 ? 'btn btn-secondary' : 'btn btn-primary'} onClick={props.onBack}>
      {props.close === '/' ? 'Back to Home' : 'Back to the course'}
    </button>
  );

  return (
    <PracticeFrame close={props.close} progress={1} label={`${total}/${total}`}>
      <main className="screen-main practice-main">
        <h1 className="exercise-title">Practice done</h1>
        <p>
          You answered {done} of {total} {total === 1 ? 'exercise' : 'exercises'}.
        </p>
        {rows.length > 0 && (
          <>
            <div className="exam-score" role="status">
              <span className="set-number">{pointsText(totals.points)}</span>
              <span>
                <strong>
                  of {pointsText(totals.max)} points{totals.waiting > 0 ? ' graded so far' : ''}
                </strong>
                {totals.waiting > 0 && (
                  <span className="subtitle">{totals.waiting === 1 ? '1 answer waits' : `${totals.waiting} answers wait`} for grading</span>
                )}
              </span>
            </div>
            {comesBack && <p className="note">{comesBack}</p>}
            <section className="section" aria-labelledby="round-answers">
              <h2 id="round-answers" className="section-title">
                Your answers
              </h2>
              <ul className="card plain-list" aria-labelledby="round-answers">
                {rows.map((row) => (
                  <li key={row.exercise.id} className="row">
                    <button type="button" className="row-link row-main" onClick={() => props.open(row.n)}>
                      <span className="row-title-small">{title(row.exercise)}</span>
                      <span className="row-detail">{roundComment(row)}</span>
                    </button>
                    <RoundMargin row={row} />
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
      <footer className="screen-footer">
        {missed.length > 0 ? (
          <>
            <button type="button" className="btn btn-primary" onClick={() => props.missedAgain(missed.map((r) => r.exercise.id))}>
              {missed.length === 1 ? 'Practise the one you missed' : `Practise the ${missed.length} you missed`}
            </button>
            {back}
          </>
        ) : (
          <>
            {back}
            <button type="button" className="btn btn-secondary" onClick={props.again}>
              Practise again
            </button>
          </>
        )}
      </footer>
    </PracticeFrame>
  );
}
