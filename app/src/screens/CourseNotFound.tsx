import { Link } from 'react-router';
import { SubScreen } from '../components/Screens.tsx';

export function CourseNotFound() {
  return (
    <SubScreen title="Course not found" back={{ to: '/courses', label: 'Back to courses' }}>
      <h1 className="subpage-title">Course not found</h1>
      <p className="subtitle">It may have been deleted.</p>
      <Link to="/courses" className="btn btn-secondary">
        Show all courses
      </Link>
    </SubScreen>
  );
}
