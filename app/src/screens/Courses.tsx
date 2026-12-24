import { Link } from 'react-router';
import type { Course } from '@kazuguru/shared';
import { ChevronIcon, PlusIcon } from '../components/Icons.tsx';
import { CourseTile, courseLook } from '../components/CourseLook.tsx';
import { TabScreen } from '../components/Screens.tsx';
import { useCourses, useDue, useTopicCounts } from '../db/hooks.ts';
import { formatDate } from '../lib/dates.ts';

export function Courses() {
  const courses = useCourses();
  const topicCounts = useTopicCounts();
  const due = useDue();
  if (!courses || !topicCounts || !due) return null;
  const dueCounts = new Map<string, number>();
  for (const d of due) dueCounts.set(d.courseId, (dueCounts.get(d.courseId) ?? 0) + 1);

  const active = courses.filter((c) => !c.archived);
  const archived = courses.filter((c) => c.archived);

  if (courses.length === 0) {
    return (
      <TabScreen title="Courses">
        <div className="paper">
          <h2 className="paper-title">No courses yet</h2>
          <p className="paper-text">Add one for each module you study. Choose the topics and the material.</p>
        </div>
        <Link to="/courses/new" className="btn btn-primary">
          <PlusIcon />
          Add course
        </Link>
      </TabScreen>
    );
  }

  return (
    <TabScreen
      title="Courses"
      action={
        <Link to="/courses/new" className="btn btn-secondary btn-icon-start">
          <PlusIcon />
          Add
        </Link>
      }
    >
      {active.length > 0 ? (
        <div className="section">
          <div className="list-head" aria-hidden="true">
            Due today
          </div>
          <CourseList courses={active} topicCounts={topicCounts} dueCounts={dueCounts} showDue />
        </div>
      ) : (
        <div className="empty-card">All your courses are archived.</div>
      )}

      {archived.length > 0 && (
        <details className="archived">
          <summary>
            <ChevronIcon />
            Archived ({archived.length})
          </summary>
          <CourseList courses={archived} topicCounts={topicCounts} dueCounts={dueCounts} showDue={false} />
        </details>
      )}
    </TabScreen>
  );
}

function CourseList(props: { courses: Course[]; topicCounts: Map<string, number>; dueCounts: Map<string, number>; showDue: boolean }) {
  return (
    <ul className="card plain-list">
      {props.courses.map((course) => {
        const topics = props.topicCounts.get(course.id) ?? 0;
        const topicText = topics === 0 ? 'No topics yet' : `${topics} ${topics === 1 ? 'topic' : 'topics'}`;
        const examText = course.exam_date ? `Exam on ${formatDate(course.exam_date)}` : 'Exam date not set';
        // As in the design, a course with neither topics nor exam date shows only "No topics yet".
        const showExam = topics > 0 || course.exam_date !== null;
        return (
          <li key={course.id} className="row">
            <div className="row-main">
              <Link to={`/courses/${course.id}`} className="row-link row-with-tile">
                <CourseTile look={courseLook(course)} size="list" />
                <span className="row-text">
                  <span className="row-title">{course.name}</span>
                  <span className="row-detail">
                    {topicText}
                    {showExam && (
                      <>
                        <br />
                        {examText}
                      </>
                    )}
                  </span>
                </span>
              </Link>
            </div>
            {props.showDue && (
              // R1: the number of exercises due today.
              <span className={(props.dueCounts.get(course.id) ?? 0) === 0 ? 'row-margin row-margin-muted' : 'row-margin'}>
                {props.dueCounts.get(course.id) ?? 0}
                <span className="visually-hidden"> exercises due today</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
