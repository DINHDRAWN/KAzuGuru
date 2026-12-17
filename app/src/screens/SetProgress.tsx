import { Link, useNavigate, useParams } from 'react-router';
import type { ExerciseSet } from '@kazuguru/shared';
import { AlertIcon, CheckIcon } from '../components/Icons.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { retrySet, stopSet } from '../db/exercises.ts';
import { useCourse, useSet, useTopics } from '../db/hooks.ts';
import { useServerState } from '../sync/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

const working = (set: ExerciseSet) => set.status === 'queued' || set.status === 'running' || set.status === 'waiting_for_budget';

/** E9, E10 (screens 19, 20): how many exercises are ready, Stop, and what to do after a failure. */
export function SetProgress() {
  const { courseId, setId } = useParams();
  const course = useCourse(courseId);
  const set = useSet(setId);
  const topics = useTopics(courseId);
  const server = useServerState();
  const navigate = useNavigate();
  const [note, showNote] = useLaterNote();

  if (course === undefined || set === undefined || topics === undefined) return null;
  if (course === null || set === null) return <CourseNotFound />;

  const topicNames = set.topic_ids.flatMap((id) => topics.find((t) => t.id === id)?.name ?? []);
  const subtitle = [course.name, ...topicNames].join(', ');
  const missing = set.count - set.ready;
  const back = `/courses/${course.id}`;
  const practise = `/courses/${course.id}/practice?set=${set.id}`;
  const files = set.material_ids.length;

  let title = 'Creating exercises';
  if (set.status === 'done' && missing <= 0) title = set.count === 1 ? 'The exercise is ready' : `${set.count} exercises are ready`;
  else if (set.status === 'failed' || set.status === 'stopped') title = missing === 1 ? '1 exercise is missing' : `${missing} exercises are missing`;

  function retry() {
    if (server?.status === 'away') return showNote(LATER.createNeedsServer);
    void retrySet(set!.id);
  }

  return (
    <SubScreen
      title={title}
      back={{ to: back, label: 'Back to the course' }}
      footer={
        working(set) ? (
          <div className="footer-row">
            <button type="button" className="btn btn-secondary" onClick={() => void stopSet(set.id)}>
              Stop
            </button>
            <Link to={back} className="btn btn-primary footer-grow">
              Back to the course
            </Link>
          </div>
        ) : undefined
      }
    >
      <div className="set-head">
        <h1 className="subpage-title">{title}</h1>
        <span className="subtitle">{subtitle}</span>
      </div>
      <div className="set-count" role="status">
        <span className="set-number">{set.ready}</span> of {set.count} ready
      </div>
      <div className="meter" aria-hidden="true">
        <div className="meter-fill" style={{ width: `${Math.min(100, (set.ready / Math.max(1, set.count)) * 100)}%` }} />
      </div>

      {working(set) && (
        <>
          <ul className="card plain-list" aria-label="Steps">
            <li className="looked-row">
              <span className="looked-name">
                Reading {files} {files === 1 ? 'file' : 'files'}
              </span>
              <span className="looked-mark mono">
                {set.files_read ? <CheckIcon /> : '–'}
                <span className="visually-hidden">{set.files_read ? 'done' : 'not yet'}</span>
              </span>
            </li>
            <li className="looked-row">
              <span className="looked-name">Writing exercises</span>
              <span className="looked-mark mono step-count">
                {Math.min(set.written, set.count)}/{set.count}
              </span>
            </li>
            <li className="looked-row">
              <span className="looked-name">Checking every answer</span>
              <span className="looked-mark mono step-count">
                {Math.min(set.checked, set.count)}/{set.count}
              </span>
            </li>
          </ul>
          <p className="note">
            {set.status === 'waiting_for_budget'
              ? 'Waiting: the monthly AI limit is reached. It continues with a higher limit under Settings › AI spending, or next month.'
              : 'You can close the app. Your mini PC keeps working.'}
          </p>
        </>
      )}

      {!working(set) && missing > 0 && (
        <>
          <div className="problem-card" role="alert">
            <AlertIcon />
            <div>
              <p className="problem-title">{set.status === 'stopped' ? 'Stopped' : (set.error ?? 'Creating stopped')}</p>
              <p className="subtitle">
                {set.ready === 0
                  ? 'No exercise was finished.'
                  : set.ready === 1
                    ? 'The finished exercise is saved.'
                    : `The ${set.ready} finished exercises are saved.`}
              </p>
            </div>
          </div>
          <div className="section">
            <button type="button" className="btn btn-primary" aria-describedby="set-note" onClick={retry}>
              Create the missing {missing}
            </button>
            {set.ready > 0 && (
              <Link to={practise} className="btn btn-secondary">
                Practise the {set.ready}
              </Link>
            )}
            <LaterNote note={note} id="set-note" />
          </div>
        </>
      )}

      {set.status === 'done' && missing <= 0 && (
        <div className="section">
          <button type="button" className="btn btn-primary" onClick={() => navigate(practise)}>
            {set.count === 1 ? 'Practise it' : `Practise the ${set.count}`}
          </button>
          <Link to={back} className="btn btn-secondary">
            Back to the course
          </Link>
        </div>
      )}
    </SubScreen>
  );
}
