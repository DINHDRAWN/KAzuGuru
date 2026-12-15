import { Link, useParams } from 'react-router';
import { CheckIcon } from '../components/Icons.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { useCourse, useTopics } from '../db/hooks.ts';
import { formatDate } from '../lib/dates.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** A course before it has material: the three steps from screen 13. */
export function Course() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const topics = useTopics(courseId);
  const [note, showNote] = useLaterNote();

  if (course === undefined || topics === undefined) return null;
  if (course === null) return <CourseNotFound />;

  const hasTopics = topics.length > 0;

  return (
    <SubScreen
      title={course.name}
      back={{ to: '/courses', label: 'Back to courses' }}
      action={
        <Link to={`/courses/${course.id}/edit`} className="header-action" aria-label={`Edit ${course.name}`}>
          Edit
        </Link>
      }
    >
      <div>
        <h1 className="subpage-title">{course.name}</h1>
        <p className="subtitle">
          {course.exam_date ? `Exam on ${formatDate(course.exam_date)}` : 'Exam date not set'}
          {course.archived && ' · Archived'}
        </p>
      </div>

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
            <Link
              to={`/courses/${course.id}/topics`}
              className={hasTopics ? 'btn btn-secondary' : 'btn btn-primary'}
            >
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
            <div>
              <button
                type="button"
                className={hasTopics ? 'btn btn-primary btn-full' : 'btn btn-secondary btn-full'}
                aria-describedby="material-note"
                onClick={() => showNote(LATER.material)}
              >
                Add material
              </button>
              <LaterNote note={note} id="material-note" />
            </div>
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
    </SubScreen>
  );
}
