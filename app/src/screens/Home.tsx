import { Link } from 'react-router';
import { OfflineIcon } from '../components/Icons.tsx';
import { TabScreen } from '../components/Screens.tsx';
import { useCourses, useDue, useWeakestTopics } from '../db/hooks.ts';
import type { DueExercise, TopicStats } from '../db/repetition.ts';
import type { Course } from '@kazuguru/shared';
import { useServerState, useWaiting } from '../sync/hooks.ts';
import { examsForHome, formatDateWithWeekday, todayLocal } from '../lib/dates.ts';
import { CourseTile, courseLook } from '../components/CourseLook.tsx';

export function Home() {
  const courses = useCourses();
  const server = useServerState();
  const waiting = useWaiting();
  const due = useDue();
  const weakest = useWeakestTopics();
  if (!courses || !due || !weakest) return null;

  // The number of waiting changes shows only while the server cannot be reached (SPEC, Screens).
  const showWaiting = server?.status === 'away' && (waiting?.count ?? 0) > 0;
  const waitingAction = showWaiting ? (
    <Link
      to="/sync"
      className="waiting-button"
      aria-label={`${waiting!.count} ${waiting!.count === 1 ? 'change is' : 'changes are'} waiting for the server`}
    >
      <OfflineIcon />
      {waiting!.count} waiting
    </Link>
  ) : undefined;

  // Before the first course: only "Add your first course" and empty sections (SPEC, Screens).
  const firstStart = courses.length === 0;
  const exams = examsForHome(courses, todayLocal());
  const anyDated = exams.some((e) => e.daysLeft !== null);
  // Nothing due: the weakest topic is the next thing to practise.
  const next = due.length === 0 ? weakest[0] : undefined;

  return (
    <TabScreen title="Home" tagline={firstStart} action={waitingAction}>
      {firstStart ? (
        <section className="hero" aria-labelledby="hero-title">
          <h2 id="hero-title" className="hero-title">
            Add your first course
          </h2>
          <Link to="/courses/new" className="hero-button">
            Add course
          </Link>
        </section>
      ) : (
        <section className="hero" aria-label="Exercises due">
          <div className="hero-count">
            <span className="hero-number">{due.length}</span>
            <span className="hero-label">{due.length === 1 ? 'exercise due' : 'exercises due'}</span>
          </div>
          <p className="hero-text">{dueText(due, courses)}</p>
          {due.length > 0 && (
            <Link to="/practice?due=1" className="hero-button">
              Start practice
            </Link>
          )}
          {next && (
            <Link to={practiseTopic(next)} className="hero-button">
              Practise {next.name}
            </Link>
          )}
        </section>
      )}

      <section className="section" aria-labelledby="exams-title">
        <div className="section-head">
          <h2 id="exams-title" className="section-title">
            Exams
          </h2>
          {anyDated && <span className="section-note">Days left</span>}
        </div>
        {exams.length === 0 ? (
          <div className="empty-card">Your exam dates appear here.</div>
        ) : (
          <ul className="card plain-list">
            {exams.map((exam) =>
              exam.daysLeft !== null ? (
                <li key={exam.course.id} className="row">
                  <Link to={`/courses/${exam.course.id}`} className="row-main exam-row row-link row-with-tile">
                    <CourseTile look={courseLook(exam.course)} size="row" />
                    <span className="row-text">
                      <span className="row-title-small">{exam.course.name}</span>
                      <span className="row-detail">{formatDateWithWeekday(exam.course.exam_date!)}</span>
                    </span>
                  </Link>
                  <span className="row-margin">
                    {exam.daysLeft}
                    <span className="visually-hidden"> {exam.daysLeft === 1 ? 'day' : 'days'} left</span>
                  </span>
                </li>
              ) : (
                <li key={exam.course.id} className="row row-action">
                  <Link to={`/courses/${exam.course.id}`} className="row-link row-with-tile">
                    <CourseTile look={courseLook(exam.course)} size="row" />
                    <span className="row-text">
                      <span className="row-title-small">{exam.course.name}</span>
                      <span className="row-detail">No exam date yet</span>
                    </span>
                  </Link>
                  <Link
                    to={`/courses/${exam.course.id}/edit`}
                    className="btn btn-text"
                    aria-label={`Set exam date for ${exam.course.name}`}
                  >
                    Set date
                  </Link>
                </li>
              ),
            )}
          </ul>
        )}
      </section>

      <section className="section" aria-labelledby="weak-title">
        <div className="section-head">
          <h2 id="weak-title" className="section-title">
            Weakest topics
          </h2>
          {weakest.length > 0 && <span className="section-note">Score out of 100</span>}
        </div>
        {weakest.length === 0 ? (
          <div className="empty-card">Your weakest topics appear here once you have practised.</div>
        ) : (
          <ul className="card plain-list">
            {weakest.map((topic) => (
              <li key={topic.topicId} className="row">
                <Link to={practiseTopic(topic)} className="row-main row-link">
                  <span className="row-title-small">
                    <span className="visually-hidden">Practise </span>
                    {topic.name}
                  </span>
                  <span className="row-detail">{courses.find((c) => c.id === topic.courseId)?.name}</span>
                </Link>
                <span className={topic.score! < 50 ? 'row-margin row-margin-low' : 'row-margin'}>
                  {topic.score}
                  <span className="visually-hidden"> out of 100</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </TabScreen>
  );
}

/** A weakest topic opens its practice at once; closing it comes back to Home. */
function practiseTopic(topic: TopicStats): string {
  return `/courses/${topic.courseId}/practice?topics=${topic.topicId}&from=home`;
}

/** "5 from Example course 1, 14 from Example course 2" */
function dueText(due: DueExercise[], courses: Course[]): string {
  if (due.length === 0) return 'Exercises you have answered come back here on the day they are due.';
  const counts = new Map<string, number>();
  for (const d of due) counts.set(d.courseId, (counts.get(d.courseId) ?? 0) + 1);
  const parts = [...counts].map(([id, n]) => `${n} from ${courses.find((c) => c.id === id)?.name ?? 'a course'}`);
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
