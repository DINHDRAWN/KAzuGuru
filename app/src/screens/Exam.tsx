import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { formatTimeLeft, timeLeftMs, type AttemptAnswer, type ExamDraft } from '@kazuguru/shared';
import { AnswerEditor } from '../components/AnswerEditor.tsx';
import { CheckIcon, FlagIcon, LeftIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { answered, handIn, saveDraft, sendDraft, startRun } from '../db/exams.ts';
import { useCourse, useExam, useExamExercises, useRun, useRuns } from '../db/hooks.ts';
import { deviceKind } from '../lib/device.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

const pointsText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** A mock exam before it starts, or where its sitting continues (M1, M3). */
export function ExamHome() {
  const { courseId, examId } = useParams();
  const course = useCourse(courseId);
  const exam = useExam(examId);
  const exercises = useExamExercises(examId);
  const runs = useRuns(examId);
  const navigate = useNavigate();

  if (course === undefined || exam === undefined || exercises === undefined || runs === undefined) return null;
  if (course === null || exam === null) return <CourseNotFound />;

  // A sitting that runs continues where it was, with the time counted from its start.
  const running = runs.find((r) => r.handed_in_at === null);
  if (running) return <Navigate to={`/courses/${course.id}/exams/${exam.id}/runs/${running.id}`} replace />;
  const last = runs[0];
  const where = deviceKind() === 'device' ? 'this device' : `this ${deviceKind()}`;

  return (
    <SubScreen
      title={exam.title}
      back={{ to: `/courses/${course.id}?tab=exams`, label: 'Back to the course' }}
      action={
        <Link to={`/courses/${course.id}/exams/${exam.id}/edit`} className="header-action" aria-label={`Edit ${exam.title}`}>
          Edit
        </Link>
      }
      footer={
        <button
          type="button"
          className="btn btn-primary"
          disabled={exercises.length === 0}
          onClick={async () => navigate(`/courses/${course.id}/exams/${exam.id}/runs/${await startRun(exam)}`, { replace: true })}
        >
          {last ? 'Take it again' : 'Start the exam'}
        </button>
      }
    >
      <div className="set-head">
        <h1 className="subpage-title">{exam.title}</h1>
        <span className="subtitle">{course.name}</span>
      </div>
      <ul className="card plain-list" aria-label="About this exam">
        <li className="looked-row">
          <span className="looked-name">Questions</span>
          <span className="looked-mark mono step-count">{exercises.length}</span>
        </li>
        <li className="looked-row">
          <span className="looked-name">Time</span>
          <span className="looked-mark mono step-count">{exam.duration_minutes} min</span>
        </li>
        <li className="looked-row">
          <span className="looked-name">Points</span>
          <span className="looked-mark mono step-count">{pointsText(exam.total_points)}</span>
        </li>
      </ul>
      <ul className="exam-rules">
        <li>The time runs from the start, also when the app is closed.</li>
        <li>Every answer is saved on {where} as you write it, also without internet.</li>
        <li>Solutions are shown after you hand in. When the time is up, the exam is handed in by itself.</li>
      </ul>
      {last && (
        <Link to={`/courses/${course.id}/exams/${exam.id}/runs/${last.id}/results`} className="btn btn-secondary">
          See the last result
        </Link>
      )}
    </SubScreen>
  );
}

/** M3–M5 (screens 33, 34): the sitting, with the time left, the overview, and handing in. */
export function ExamRun() {
  const { courseId, examId, runId } = useParams();
  const [params, setParams] = useSearchParams();
  const course = useCourse(courseId);
  const exam = useExam(examId);
  const exercises = useExamExercises(examId);
  const run = useRun(runId);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<ExamDraft | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [asking, setAsking] = useState(false);
  const handingIn = useRef(false);
  const where = deviceKind() === 'device' ? 'this device' : `this ${deviceKind()}`;

  // The draft as last saved; then this screen's own copy, saved after every change.
  useEffect(() => {
    if (run && !draft) setDraft(run.draft_answers);
  }, [run, draft]);

  // Reopened: send what was saved before the app was closed.
  useEffect(() => {
    if (!runId) return;
    void sendDraft(runId);
    return () => void sendDraft(runId);
  }, [runId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const results = `/courses/${courseId}/exams/${examId}/runs/${runId}/results`;
  const left = run && exam ? timeLeftMs(run, exam, now) : 1;

  async function finish() {
    if (handingIn.current || !runId) return;
    handingIn.current = true;
    await handIn(runId);
    navigate(results, { replace: true });
  }

  // M3: when the time is up, the exam is handed in by itself, with everything saved.
  useEffect(() => {
    if (run && !run.handed_in_at && left <= 0) void finish();
  });

  if (course === undefined || exam === undefined || exercises === undefined || run === undefined) return null;
  if (course === null || exam === null || run === null) return <CourseNotFound />;
  if (run.handed_in_at && !handingIn.current) return <Navigate to={results} replace />;
  if (!draft || exercises.length === 0) return null;

  const n = Math.min(Math.max(1, Number(params.get('q')) || 1), exercises.length);
  const exercise = exercises[n - 1]!;
  const go = (q: number) => setParams({ q: String(q) }, { replace: true });

  function change(answer: AttemptAnswer) {
    const next = { ...draft!, answers: { ...draft!.answers, [exercise.id]: answer } };
    setDraft(next);
    void saveDraft(run!.id, next);
  }

  function toggleMark() {
    const marked = draft!.marked.includes(exercise.id) ? draft!.marked.filter((id) => id !== exercise.id) : [...draft!.marked, exercise.id];
    const next = { ...draft!, marked };
    setDraft(next);
    void saveDraft(run!.id, next);
  }

  const open = exercises.map((e, i) => (answered(draft.answers[e.id]) ? null : i + 1)).filter((q): q is number => q !== null);
  const marked = exercises.map((e, i) => (draft.marked.includes(e.id) ? i + 1 : null)).filter((q): q is number => q !== null);
  const isMarked = draft.marked.includes(exercise.id);
  const [title, ...task] = exercise.prompt.split('\n');

  return (
    <div className="screen">
      <header className="exam-header">
        <span className="exam-title">{exam.title}</span>
        <div className="exam-time-row">
          <span className="exam-time" role="timer" aria-label={`Time left: ${formatTimeLeft(left)}`}>
            {formatTimeLeft(left)}
          </span>
          <button type="button" className="btn btn-secondary" onClick={() => setAsking(true)}>
            Hand in
          </button>
        </div>
        <nav className="exam-overview" aria-label="Questions">
          {exercises.map((e, i) => {
            const done = answered(draft.answers[e.id]);
            const flag = draft.marked.includes(e.id);
            return (
              <button
                key={e.id}
                type="button"
                className={`exam-dot${done ? ' exam-dot-done' : ''}`}
                aria-current={i + 1 === n ? 'step' : undefined}
                aria-label={`Question ${i + 1}${done ? ', answered' : ''}${flag ? ', marked for review' : ''}`}
                onClick={() => go(i + 1)}
              >
                {i + 1}
                <span className="exam-dot-mark" aria-hidden="true">
                  {flag ? <FlagIcon size={11} /> : done ? <CheckIcon size={11} /> : null}
                </span>
              </button>
            );
          })}
        </nav>
      </header>
      <main className="screen-main practice-main">
        <div className="exercise-meta">
          <h1 className="exam-question">Question {n}</h1>
          <span className="exercise-points">
            {pointsText(exercise.points)} {exercise.points === 1 ? 'point' : 'points'}
          </span>
        </div>
        <p className="exercise-task">
          <strong>{title}</strong>
          {task.length > 0 && `\n${task.join('\n')}`}
        </p>
        <AnswerEditor key={exercise.id} exercise={exercise} answer={draft.answers[exercise.id]} onChange={change} />
      </main>
      <footer className="screen-footer">
        <div className="exam-status">
          <span className="note">
            <CheckIcon /> Saved on {where}
          </span>
          <button type="button" className="btn-link" aria-pressed={isMarked} onClick={toggleMark}>
            <FlagIcon />
            {isMarked ? 'Marked for review' : 'Mark for review'}
          </button>
        </div>
        <div className="footer-row">
          <button type="button" className="btn btn-secondary pager-button" aria-label="Previous question" disabled={n === 1} onClick={() => go(n - 1)}>
            <LeftIcon />
          </button>
          <button type="button" className="btn btn-primary footer-grow" onClick={() => (n < exercises.length ? go(n + 1) : setAsking(true))}>
            {n < exercises.length ? 'Next question' : 'Hand in'}
          </button>
        </div>
      </footer>
      {asking && <HandInSheet open={open} marked={marked} onKeep={() => setAsking(false)} onHandIn={() => void finish()} />}
    </div>
  );
}

function list(numbers: number[]): string {
  if (numbers.length === 1) return `${numbers[0]}`;
  return `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}

/** M5 (screen 34): before handing in, the open and marked questions are named. */
function HandInSheet(props: { open: number[]; marked: number[]; onKeep: () => void; onHandIn: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  const parts: string[] = [];
  if (props.open.length) parts.push(`${props.open.length === 1 ? 'Question' : 'Questions'} ${list(props.open)} ${props.open.length === 1 ? 'is' : 'are'} still open.`);
  if (props.marked.length) parts.push(`You marked ${props.marked.length === 1 ? 'question' : 'questions'} ${list(props.marked)} for review.`);
  if (parts.length === 0) parts.push('All questions are answered.');
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="hand-in-title"
      onCancel={(e) => {
        e.preventDefault();
        props.onKeep();
      }}
    >
      <div className="sheet-body">
        <div>
          <h2 id="hand-in-title" className="sheet-title">
            Hand in now?
          </h2>
          <p className="sheet-text">{parts.join(' ')}</p>
        </div>
        <div className="sheet-actions">
          <button type="button" className="btn btn-primary" onClick={props.onKeep}>
            Keep working
          </button>
          <button type="button" className="btn btn-secondary" onClick={props.onHandIn}>
            Hand in
          </button>
        </div>
      </div>
    </dialog>
  );
}
