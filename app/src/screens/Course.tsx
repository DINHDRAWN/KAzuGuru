import { useState } from 'react';
import { Link, Outlet, useNavigate, useParams, useSearchParams } from 'react-router';
import { examResult, timeLeftMs, type Course as CourseRecord, type Material, type Topic } from '@kazuguru/shared';
import { CheckIcon, CloseIcon, PlusIcon } from '../components/Icons.tsx';
import { AskBar } from './Ask.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { useCourse, useDue, useExams, useMaterials, useOpenSets, usePracticeExercises, useSets, useTopicStats, useTopics, useUploads } from '../db/hooks.ts';
import { setTitle } from '../db/exercises.ts';
import { examExercises, listRuns, runAttempts } from '../db/exams.ts';
import { useLiveQuery } from 'dexie-react-hooks';
import { DownloadRow } from './Download.tsx';
import { endSession, unfinishedSession } from '../lib/practiceSession.ts';
import { approveMaterial, deleteMaterial, retryMaterial } from '../db/materials.ts';
import { formatDate, formatWhen } from '../lib/dates.ts';
import { CourseTile, courseLook } from '../components/CourseLook.tsx';
import { statusLine } from '../lib/materialStatus.ts';
import { useServerState } from '../sync/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** A course: the three first steps (screen 13) until it has material, then screen 17. */
export function Course() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const topics = useTopics(courseId);
  const materials = useMaterials(courseId);

  if (course === undefined || topics === undefined || materials === undefined) return null;
  if (course === null) return <CourseNotFound />;

  return (
    <SubScreen
      title={course.name}
      back={{ to: '/courses', label: 'Back to courses' }}
      action={
        <Link to={`/courses/${course.id}/edit`} className="header-action" aria-label={`Edit ${course.name}`}>
          Edit
        </Link>
      }
      footer={materials.length > 0 ? <AskBar courseId={course.id} /> : undefined}
    >
      <div className="course-title">
        <CourseTile look={courseLook(course)} size="title" />
        <div className="course-title-text">
          <h1 className="subpage-title">{course.name}</h1>
          <p className="subtitle">
            {course.exam_date ? `Exam on ${formatDate(course.exam_date)}` : 'Exam date not set'}
            {course.archived && ' · Archived'}
          </p>
        </div>
      </div>
      {materials.length === 0 ? (
        <FirstSteps course={course} topics={topics} />
      ) : (
        <InUse course={course} topics={topics} materials={materials} />
      )}
      <Outlet />
    </SubScreen>
  );
}

/** "Add material" needs the server; offline the button explains why (SPEC, Offline use). */
function AddMaterialButton(props: { courseId: string; primary: boolean; label?: string; noteId: string }) {
  const server = useServerState();
  const navigate = useNavigate();
  const [note, showNote] = useLaterNote();
  return (
    <div>
      <button
        type="button"
        className={props.primary ? 'btn btn-primary btn-full' : 'btn btn-secondary btn-full'}
        aria-describedby={props.noteId}
        onClick={() => (server?.status === 'away' ? showNote(LATER.needsServer) : navigate(`/courses/${props.courseId}/material/new`))}
      >
        {props.label ?? 'Add material'}
      </button>
      <LaterNote note={note} id={props.noteId} />
    </div>
  );
}

function FirstSteps({ course, topics }: { course: CourseRecord; topics: Topic[] }) {
  const hasTopics = topics.length > 0;
  return (
    <ol className="card steps">
      <li className="step">
        <span className="step-number" aria-hidden="true">
          1
        </span>
        <div className="step-body">
          {hasTopics ? (
            <div>
              <h2 className="step-title">Topics</h2>
              <p className="step-done">
                <CheckIcon />
                {topics.length} {topics.length === 1 ? 'topic' : 'topics'}
              </p>
            </div>
          ) : (
            <div>
              <h2 className="step-title">Add topics</h2>
              <p className="subtitle">Write down what the exam covers.</p>
            </div>
          )}
          <Link to={`/courses/${course.id}/topics`} className={hasTopics ? 'btn btn-secondary' : 'btn btn-primary'}>
            {hasTopics ? 'Edit topics' : 'Add topics'}
          </Link>
        </div>
      </li>
      <li className="step">
        <span className="step-number" aria-hidden="true">
          2
        </span>
        <div className="step-body">
          <div>
            <h2 className="step-title">Add material</h2>
            <p className="subtitle">Scripts, slides, exercise sheets, old exams or notes.</p>
          </div>
          <AddMaterialButton courseId={course.id} primary={hasTopics} noteId="material-note" />
        </div>
      </li>
      <li className="step step-inactive">
        <span className="step-number" aria-hidden="true">
          3
        </span>
        <div className="step-body">
          <div>
            <h2 className="step-title">Create exercises and mock exams</h2>
            <p className="subtitle">Possible as soon as there is material.</p>
          </div>
        </div>
      </li>
    </ol>
  );
}

type Tab = 'topics' | 'material' | 'sets' | 'exams';

/** Screen 17: practise, create, ask, download, and the tabs. Later features explain themselves. */
function InUse({ course, topics, materials }: { course: CourseRecord; topics: Topic[]; materials: Material[] }) {
  const [params, setParams] = useSearchParams();
  const tab = (['topics', 'material', 'sets', 'exams'].includes(params.get('tab') ?? '') ? params.get('tab') : 'topics') as Tab;
  const [note, showNote] = useLaterNote();
  const navigate = useNavigate();
  const exercises = usePracticeExercises(course.id);
  const due = useDue(course.id);
  const stats = useTopicStats(course.id);
  // A practice that is not finished can be continued (it is kept on this device).
  const [unfinished] = useState(() => unfinishedSession(course.id));
  const sets = useOpenSets(course.id);
  const tabs: [Tab, string][] = [
    ['topics', 'Topics'],
    ['material', 'Material'],
    // E11: every set of exercises, to practise again at any time.
    ['sets', 'Exercises'],
    ['exams', 'Mock exams'],
  ];

  // Screen 17: Practise and Create side by side; Ask is the bar at the bottom (A9).
  const create = (
    <Link to={`/courses/${course.id}/create`} className="btn btn-secondary">
      <PlusIcon />
      Create
    </Link>
  );

  return (
    <>
      <div className="course-actions">
        {unfinished ? (
          <>
            <button
              type="button"
              className="btn btn-primary btn-two-lines"
              onClick={() =>
                navigate(`/courses/${course.id}/practice?${unfinished.query}${unfinished.next}`)
              }
            >
              Continue practice
              <span className="btn-detail">
                {unfinished.done} of {unfinished.total} done
              </span>
            </button>
            <button
              type="button"
              className="btn btn-text"
              onClick={() => {
                endSession(unfinished.key);
                navigate(`/courses/${course.id}/practice`);
              }}
            >
              Start a new practice
            </button>
            {create}
          </>
        ) : (
          <div className="course-actions-row">
            <button
              type="button"
              className="btn btn-primary"
              aria-describedby="course-note"
              onClick={() =>
                due && due.length > 0
                  ? navigate(`/courses/${course.id}/practice?due=1`)
                  : exercises && exercises.length > 0
                    ? navigate(`/courses/${course.id}/practice`)
                    : showNote(LATER.practise)
              }
            >
              {due && due.length > 0 ? `Practise, ${due.length} due` : 'Practise'}
            </button>
            {create}
          </div>
        )}
        <LaterNote note={note} id="course-note" />
      </div>

      {sets && sets.length > 0 && (
        <ul className="card plain-list" aria-label="Exercises being created">
          {sets.map((set) => (
            <li key={set.id} className="row">
              <Link to={`/courses/${course.id}/sets/${set.id}`} className="row-link row-main">
                <span className="row-title-small">
                  {set.status === 'failed' || set.status === 'stopped'
                    ? `${set.count - set.ready} of ${set.count} exercises are missing`
                    : `Creating exercises: ${set.ready} of ${set.count} ready`}
                </span>
                {set.error && <span className="row-detail error-text">{set.error}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <DownloadRow course={course} exercises={exercises?.length ?? 0} />

      <div className="tabs" role="group" aria-label="Course content">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="tab"
            aria-pressed={tab === key}
            onClick={() => setParams({ tab: key }, { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'topics' && (
        <div className="section">
          {topics.length > 0 ? (
            <ul className="card plain-list">
              {topics.map((topic) => {
                const stat = stats?.find((s) => s.topicId === topic.id);
                const score = stat?.score ?? null;
                const count = stat?.exercises ?? 0;
                return (
                  <li key={topic.id} className="row">
                    <div className="row-main">
                      <span className="row-title-small">{topic.name}</span>
                      <span className="row-detail">
                        {score === null ? 'Not practised yet' : `${count} ${count === 1 ? 'exercise' : 'exercises'}`}
                      </span>
                    </div>
                    {score === null ? (
                      <span className="row-margin row-margin-muted">
                        –<span className="visually-hidden">no score yet</span>
                      </span>
                    ) : (
                      <span className={score < 50 ? 'row-margin row-margin-low' : 'row-margin'}>
                        {score}
                        <span className="visually-hidden"> out of 100</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="empty-card">No topics yet. The pages of your files are matched to the topics you add.</div>
          )}
          <Link to={`/courses/${course.id}/topics`} className="btn btn-secondary">
            Edit topics
          </Link>
        </div>
      )}

      {tab === 'material' && <MaterialTab course={course} topics={topics} materials={materials} />}

      {tab === 'sets' && <SetsTab course={course} topics={topics} />}

      {tab === 'exams' && <ExamsTab courseId={course.id} />}
    </>
  );
}

/** C2, C3: the files of the course, with their progress, Try again and Delete. */
function MaterialTab({ course, topics, materials }: { course: CourseRecord; topics: Topic[]; materials: Material[] }) {
  const uploads = useUploads();
  const [toDelete, setToDelete] = useState<Material | null>(null);

  return (
    <div className="section">
      <ul className="card plain-list" aria-label="Files">
        {materials.map((material) => {
          const line = statusLine(material, topics, uploads?.get(material.id));
          const pagesPath = `/courses/${course.id}/materials/${material.id}/pages/1`;
          return (
            <li key={material.id} className="row material-row">
              <div className="row-main">
                {material.page_count > 0 ? (
                  <Link to={pagesPath} className="row-link" aria-label={`Open ${material.name}`}>
                    <span className="row-title-small">{material.name}</span>
                  </Link>
                ) : (
                  <span className="row-title-small">{material.name}</span>
                )}
                <span className={line.problem ? 'row-detail error-text' : 'row-detail'} role="status">
                  {line.text}
                </span>
                {material.status === 'processing' && material.progress_total > 0 && (
                  <span
                    className="progress"
                    role="progressbar"
                    aria-label={`Progress of ${material.name}`}
                    aria-valuemin={0}
                    aria-valuemax={material.progress_total}
                    aria-valuenow={material.progress_done}
                  >
                    <span style={{ width: `${Math.round((material.progress_done / material.progress_total) * 100)}%` }} />
                  </span>
                )}
                {material.status === 'waiting_for_approval' && (
                  <button type="button" className="btn btn-text" onClick={() => approveMaterial(material.id)}>
                    Start
                  </button>
                )}
                {material.status === 'failed' && (
                  <button type="button" className="btn btn-text" onClick={() => retryMaterial(material.id)}>
                    Try again
                  </button>
                )}
                {material.status === 'waiting_for_budget' && (
                  <Link to="/settings/ai-spending" className="btn btn-text">
                    AI spending
                  </Link>
                )}
              </div>
              <button type="button" className="icon-button" aria-label={`Delete ${material.name}`} onClick={() => setToDelete(material)}>
                <CloseIcon />
              </button>
            </li>
          );
        })}
      </ul>
      <AddMaterialButton courseId={course.id} primary={false} noteId="material-tab-note" />

      <Sheet
        open={toDelete !== null}
        title={`Delete ${toDelete?.name ?? ''}?`}
        text="The file and its pages are removed from your server and every device."
        onClose={() => setToDelete(null)}
      >
        <button type="button" className="btn btn-primary" autoFocus onClick={() => setToDelete(null)}>
          Keep file
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-danger"
          onClick={async () => {
            const material = toDelete;
            setToDelete(null);
            if (material) await deleteMaterial(material.id);
          }}
        >
          Delete
        </button>
      </Sheet>
    </div>
  );
}

/** E11: the sets of exercises of a course, newest first; each can be practised again at any time. */
function SetsTab({ course, topics }: { course: CourseRecord; topics: Topic[] }) {
  const sets = useSets(course.id);
  if (!sets) return null;
  const topicText = (ids: string[]) =>
    ids.length === 0 ? 'Whole course' : ids.flatMap((id) => topics.find((t) => t.id === id)?.name ?? []).join(', ') || 'Whole course';
  return (
    <div className="section">
      {sets.length === 0 ? (
        <div className="empty-card">The exercises you create appear here, to practise again at any time.</div>
      ) : (
        <ul className="card plain-list" aria-label="Exercise sets">
          {sets.map(({ set, exercises, lastPractised, score }) => {
            const unit = set.from_summary_id ? (exercises === 1 ? 'card' : 'cards') : exercises === 1 ? 'exercise' : 'exercises';
            return (
              <li key={set.id} className="row">
                <Link to={`/courses/${course.id}/sets/${set.id}`} className="row-link row-main">
                  <span className="row-title-small">{setTitle(set)}</span>
                  <span className="row-detail">
                    {exercises} {unit} · {topicText(set.topic_ids)}
                  </span>
                  <span className="row-detail">{lastPractised ? `Last practised ${formatWhen(lastPractised)}` : 'Not practised yet'}</span>
                </Link>
                {/* R4: scored like a topic, out of 100, in the margin. */}
                {score === null ? (
                  <span className="row-margin row-margin-muted">
                    –<span className="visually-hidden">no score yet</span>
                  </span>
                ) : (
                  <span className={score < 50 ? 'row-margin row-margin-low' : 'row-margin'}>
                    {score}
                    <span className="visually-hidden"> out of 100</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Link to={`/courses/${course.id}/create`} className="btn btn-secondary">
        Create exercises
      </Link>
    </div>
  );
}

/** The last result of a mock exam to the right of the red margin, like every score (DESIGN, Layout). */
function ExamMargin({ last }: { last?: { points: number; max: number; open: number } }) {
  if (!last) {
    return (
      <span className="row-margin row-margin-muted">
        –<span className="visually-hidden">no result yet</span>
      </span>
    );
  }
  const text = `${pointsText(last.points)}/${pointsText(last.max)}`;
  // DESIGN: a total is in ink; only a total of 0 uses the correction colour.
  const low = last.points === 0 && last.open === 0 ? ' row-margin-low' : '';
  return (
    <span className={`row-margin${text.length > 5 ? ' row-margin-wide' : ''}${low}`}>
      <span className="visually-hidden">Last result: </span>
      {text}
    </span>
  );
}

const pointsText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** The mock exams of a course, with how far each one is (M1). */
function ExamsTab({ courseId }: { courseId: string }) {
  const exams = useExams(courseId);
  const state = useLiveQuery(async () => {
    const result = new Map<string, { detail: string; last?: { points: number; max: number; open: number } }>();
    for (const exam of exams ?? []) {
      const runs = await listRuns(exam.id);
      const running = runs.find((r) => r.handed_in_at === null);
      if (running) {
        const left = Math.ceil(timeLeftMs(running, exam) / 60_000);
        result.set(exam.id, { detail: `In progress, ${left} ${left === 1 ? 'minute' : 'minutes'} left` });
      } else if (runs[0]) {
        const r = examResult(await examExercises(exam), await runAttempts(runs[0].id));
        result.set(exam.id, {
          detail: `Last taken ${formatWhen(runs[0].handed_in_at!)}${r.open > 0 ? ', some still open' : ''}`,
          last: { points: r.points, max: r.max, open: r.open },
        });
      } else result.set(exam.id, { detail: 'Not taken yet' });
    }
    return result;
  }, [exams]);
  if (!exams) return null;
  return (
    <div className="section">
      {exams.length === 0 ? (
        <div className="empty-card">Your mock exams appear here.</div>
      ) : (
        <ul className="card plain-list" aria-label="Mock exams">
          {exams.map((exam) => (
            <li key={exam.id} className="row">
              <Link to={`/courses/${courseId}/exams/${exam.id}`} className="row-link row-main">
                <span className="row-title-small">{exam.title}</span>
                <span className="row-detail">
                  {exam.exercise_ids.length} questions · {exam.duration_minutes} minutes · {exam.total_points} points
                </span>
                <span className="row-detail">{state?.get(exam.id)?.detail ?? ''}</span>
              </Link>
              <ExamMargin last={state?.get(exam.id)?.last} />
            </li>
          ))}
        </ul>
      )}
      <Link to={`/courses/${courseId}/create?mode=exam`} className="btn btn-secondary">
        Create mock exam
      </Link>
    </div>
  );
}
