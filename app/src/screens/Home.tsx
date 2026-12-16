import { Link } from 'react-router';
import { OfflineIcon } from '../components/Icons.tsx';
import { TabScreen } from '../components/Screens.tsx';
import { useCourses } from '../db/hooks.ts';
import { useServerState, useWaiting } from '../sync/hooks.ts';
import { examsForHome, formatDateWithWeekday, todayLocal } from '../lib/dates.ts';

export function Home() {
  const courses = useCourses();
  const server = useServerState();
  const waiting = useWaiting();
  if (!courses) return null;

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
            <span className="hero-number">0</span>
            <span className="hero-label">exercises due</span>
          </div>
          <p className="hero-text">Create exercises in a course to start practising.</p>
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
                  <Link to={`/courses/${exam.course.id}`} className="row-main exam-row row-link">
                    <span className="row-title-small">{exam.course.name}</span>
                    <span className="row-detail">{formatDateWithWeekday(exam.course.exam_date!)}</span>
                  </Link>
                  <span className="row-margin">
                    {exam.daysLeft}
                    <span className="visually-hidden"> {exam.daysLeft === 1 ? 'day' : 'days'} left</span>
                  </span>
                </li>
              ) : (
                <li key={exam.course.id} className="row row-action">
                  <Link to={`/courses/${exam.course.id}`} className="row-link">
                    <span className="row-title-small">{exam.course.name}</span>
                    <span className="row-detail">No exam date yet</span>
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
        </div>
        <div className="empty-card">Your weakest topics appear here once you have practised.</div>
      </section>
    </TabScreen>
  );
}
