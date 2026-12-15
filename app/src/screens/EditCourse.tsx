import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ValidationError } from '@kazuguru/shared';
import { CourseFields, type CourseFieldValues } from '../components/CourseFields.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { deleteCourse, setCourseArchived, updateCourse } from '../db/courses.ts';
import { useCourse } from '../db/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** C1: rename, change the exam date or language, archive and delete a course. */
export function EditCourse() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const navigate = useNavigate();
  const [values, setValues] = useState<CourseFieldValues | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Fill the form once, when the course has loaded.
  useEffect(() => {
    if (course && values === null) {
      setValues({ name: course.name, exam_date: course.exam_date ?? '', language: course.language });
    }
  }, [course, values]);

  if (course === undefined) return null;
  if (course === null) return <CourseNotFound />;
  if (values === null) return null;

  const coursePath = `/courses/${course.id}`;

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await updateCourse(course!.id, { ...values!, exam_date: values!.exam_date || null });
      navigate(coursePath, { replace: true });
    } catch (e) {
      if (e instanceof ValidationError) {
        setError(e.message);
        document.getElementById('course-name')?.focus();
      } else throw e;
    }
  }

  async function remove() {
    // Leave first, so this screen does not show "Course not found" for a moment.
    const id = course!.id;
    navigate('/courses', { replace: true });
    await deleteCourse(id);
  }

  return (
    <SubScreen
      title="Edit course"
      back={{ to: coursePath, label: 'Back to the course' }}
      footer={
        <button type="submit" form="edit-course" className="btn btn-primary">
          Save
        </button>
      }
    >
      <h1 className="subpage-title">Edit course</h1>
      <form id="edit-course" className="form" onSubmit={save} noValidate>
        <CourseFields
          values={values}
          error={error}
          onChange={(v) => {
            setValues(v);
            if (error) setError(null);
          }}
        />
      </form>

      <section className="danger-zone" aria-label="Archive or delete">
        <button type="button" className="btn btn-secondary" onClick={() => setCourseArchived(course.id, !course.archived)}>
          {course.archived ? 'Bring back from archive' : 'Archive course'}
        </button>
        <p className="hint">
          {course.archived
            ? 'This course is archived. It is listed at the end of Courses and not shown on Home.'
            : 'Archived courses are listed at the end of Courses and not shown on Home.'}
        </p>
        <button type="button" className="btn btn-text btn-danger" onClick={() => setConfirmDelete(true)}>
          Delete course
        </button>
      </section>

      <Sheet
        open={confirmDelete}
        title={`Delete ${course.name}?`}
        text="Its topics are deleted too. This cannot be undone."
        onClose={() => setConfirmDelete(false)}
      >
        <button type="button" className="btn btn-primary" autoFocus onClick={() => setConfirmDelete(false)}>
          Keep course
        </button>
        <button type="button" className="btn btn-secondary btn-danger" onClick={remove}>
          Delete
        </button>
      </Sheet>
    </SubScreen>
  );
}
