import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { countingScore, examResult, weakestTopics, type Attempt, type Exam, type ExamRun, type Exercise, type TopicResult } from '@kazuguru/shared';
import { ClockIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { useCourse, useExam, useExamExercises, useRun, useRunAttempts, useRunResults, useTopics } from '../db/hooks.ts';
import { formatWhen } from '../lib/dates.ts';
import { useServerState } from '../sync/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';
import { AnswerShown, ChoiceResult, Criteria, NumberResult, SelfGrade, Solution, Sources } from './Practice.tsx';

const pointsText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Whole minutes from the start to handing in, at most the exam's time. */
function minutesUsed(run: ExamRun, exam: Exam): number {
  if (!run.handed_in_at) return 0;
  return Math.min(exam.duration_minutes, Math.ceil((Date.parse(run.handed_in_at) - Date.parse(run.started_at)) / 60_000));
}

/** What to say about a topic's result. */
function topicComment(topic: TopicResult, weakest: boolean): string {
  if (topic.open > 0 && topic.points === 0) return 'Waiting for grading';
  const share = topic.points / Math.max(1, topic.max - topic.open);
  if (share >= 0.999) return 'All points';
  if (weakest) return 'Most points lost here';
  if (share >= 0.85) return 'Nearly complete';
  return topic.lost === 1 ? 'One answer lost points' : `${topic.lost} answers lost points`;
}

/** M4 (screen 35): the result of a sitting by topic, and what waits for grading. */
export function ExamResults() {
  const { courseId, examId, runId } = useParams();
  const course = useCourse(courseId);
  const exam = useExam(examId);
  const exercises = useExamExercises(examId);
  const run = useRun(runId);
  const attempts = useRunAttempts(runId);
  const topics = useTopics(courseId);
  const results = useRunResults(examId);
  const server = useServerState();
  const navigate = useNavigate();

  if ([course, exam, exercises, run, attempts, topics, results].some((x) => x === undefined)) return null;
  if (!course || !exam || !run) return <CourseNotFound />;

  const result = examResult(exercises!, attempts!);
  const weak = weakestTopics(result);
  const used = minutesUsed(run, exam);
  const base = `/courses/${course.id}/exams/${exam.id}/runs/${run.id}`;
  const name = (id: string | null) => (id ? (topics!.find((t) => t.id === id)?.name ?? 'Topic') : 'Whole course');
  const lowest = [...result.byTopic].sort((a, b) => a.points / Math.max(1, a.max - a.open) - b.points / Math.max(1, b.max - b.open))[0];

  return (
    <SubScreen
      title={`${exam.title}, result`}
      back={{ to: `/courses/${course.id}?tab=exams`, label: 'Back to the course' }}
      footer={
        <div className="footer-row">
          <Link to={`${base}/answers`} className="btn btn-secondary">
            All answers
          </Link>
          <button
            type="button"
            className="btn btn-primary footer-grow"
            disabled={weak.length === 0}
            onClick={() => navigate(`/courses/${course.id}/practice?topics=${weak.map((t) => t ?? 'none').join(',')}`)}
          >
            Practise weak topics
          </button>
        </div>
      }
    >
      <div className="set-head">
        <h1 className="subpage-title">{exam.title}</h1>
        <span className="subtitle">
          Handed in after {used} of {exam.duration_minutes} minutes
        </span>
      </div>
      <div className="exam-score">
        <span className="set-number">{pointsText(result.points)}</span>
        <span>
          <strong>
            of {pointsText(result.max)} points{result.open > 0 ? ' graded so far' : ''}
          </strong>
          {result.open > 0 && <span className="subtitle">{pointsText(result.open)} more points are still open</span>}
        </span>
      </div>

      {result.waiting > 0 && (
        <div className="waiting-card">
          <ClockIcon />
          <div className="section">
            <p className="problem-title">
              {result.waiting === 1 ? '1 open answer waits' : `${result.waiting} open answers wait`} for AI grading
            </p>
            <p className="subtitle">
              {server?.status === 'away'
                ? 'They are sent when you are back online. Or compare them with the solution now.'
                : 'The AI grades them now. Or compare them with the solution yourself.'}
            </p>
            <Link to={`${base}/answers?only=waiting`} className="btn btn-secondary">
              Grade them myself
            </Link>
          </div>
        </div>
      )}

      <section className="section" aria-labelledby="by-topic">
        <h2 id="by-topic" className="section-title">
          Points by topic
        </h2>
        <ul className="card plain-list">
          {result.byTopic.map((topic) => {
            const isLowest = result.byTopic.length > 1 && topic === lowest && topic.points < topic.max - topic.open;
            return (
              <li key={topic.topicId ?? 'none'} className="looked-row">
                <span className="looked-name">
                  <span className="looked-file">{name(topic.topicId)}</span>
                  <span className="subtitle">{topicComment(topic, isLowest)}</span>
                </span>
                <span className={isLowest ? 'looked-mark mono step-count low' : 'looked-mark mono step-count'}>
                  {pointsText(topic.points)}/{pointsText(topic.max)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {results!.length > 1 && (
        <section className="section" aria-labelledby="all-results">
          <h2 id="all-results" className="section-title">
            All results
          </h2>
          <ul className="card plain-list" aria-labelledby="all-results">
            {results!.map(({ run: other, result: r }) => {
              const when = (
                <>
                  <span className="row-title-small">{formatWhen(other.handed_in_at!)}</span>
                  <span className="row-detail">
                    {other.id === run.id ? 'This result · ' : ''}
                    {minutesUsed(other, exam)} of {exam.duration_minutes} minutes{r.open > 0 ? ' · some still open' : ''}
                  </span>
                </>
              );
              return (
                <li key={other.id} className="row" aria-current={other.id === run.id ? 'true' : undefined}>
                  {other.id === run.id ? (
                    <div className="row-main">{when}</div>
                  ) : (
                    <Link to={`/courses/${course.id}/exams/${exam.id}/runs/${other.id}/results`} className="row-link row-main" replace>
                      {when}
                    </Link>
                  )}
                  {/* DESIGN: a total is in ink; only a total of 0 uses the correction colour. */}
                  <span
                    className={`row-margin${`${pointsText(r.points)}/${pointsText(r.max)}`.length > 5 ? ' row-margin-wide' : ''}${r.points === 0 && r.open === 0 ? ' row-margin-low' : ''}`}
                  >
                    {pointsText(r.points)}/{pointsText(r.max)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </SubScreen>
  );
}

/** M4: every question of a sitting with the answer, its grade and the solution. */
export function ExamAnswers() {
  const { courseId, examId, runId } = useParams();
  const [params] = useSearchParams();
  const course = useCourse(courseId);
  const exam = useExam(examId);
  const exercises = useExamExercises(examId);
  const run = useRun(runId);
  const attempts = useRunAttempts(runId);

  if ([course, exam, exercises, run, attempts].some((x) => x === undefined)) return null;
  if (!course || !exam || !run) return <CourseNotFound />;

  const onlyWaiting = params.get('only') === 'waiting';
  const rows = exercises!
    .map((exercise, i) => ({ exercise, n: i + 1, attempt: attempts!.find((a) => a.exercise_id === exercise.id) }))
    .filter((r) => !onlyWaiting || (r.attempt && countingScore(r.attempt) === null));

  return (
    <SubScreen title={`${exam.title}, answers`} back={{ to: `/courses/${course.id}/exams/${exam.id}/runs/${run.id}/results`, label: 'Back to the result' }}>
      <div className="set-head">
        <h1 className="subpage-title">{onlyWaiting ? 'Grade them yourself' : 'All answers'}</h1>
        <span className="subtitle">{exam.title}</span>
      </div>
      {rows.length === 0 && <div className="empty-card">Nothing waits for grading any more.</div>}
      {rows.map(({ exercise, n, attempt }) => (
        <AnswerReview key={exercise.id} exercise={exercise} n={n} attempt={attempt} />
      ))}
    </SubScreen>
  );
}

function AnswerReview({ exercise, n, attempt }: { exercise: Exercise; n: number; attempt: Attempt | undefined }) {
  const score = attempt ? countingScore(attempt) : 0;
  const open = exercise.type === 'open_text' || exercise.type === 'code';
  const graded = attempt?.grading_status === 'graded_by_ai' && attempt.feedback && !attempt.feedback.unreadable;
  return (
    <article className="answer-review" aria-label={`Question ${n}`}>
      <div className="result-head">
        <div>
          <h2 className="answer-heading">
            Question {n}: {exercise.prompt.split('\n')[0]}
          </h2>
          <span className="subtitle">{attempt ? (score === null ? 'Waits for grading' : 'Graded') : 'Not answered'}</span>
        </div>
        <span className={score !== null && score >= exercise.points ? 'result-points small' : 'result-points small result-points-low'}>
          {score === null ? '–' : pointsText(score)}/{pointsText(exercise.points)}
        </span>
      </div>
      {attempt && exercise.type === 'multiple_choice' && <ChoiceResult exercise={exercise} attempt={attempt} />}
      {attempt && exercise.type === 'numeric' && <NumberResult exercise={exercise} attempt={attempt} />}
      {attempt && open && <AnswerShown attempt={attempt} />}
      {attempt && graded && <Criteria attempt={attempt} />}
      {attempt && open && score === null && <SelfGrade exercise={exercise} attemptId={attempt.id} />}
      <details className="your-answer" open={!attempt || score === null}>
        <summary>Solution</summary>
        <Solution exercise={exercise} />
      </details>
      <Sources exercise={exercise} />
    </article>
  );
}
