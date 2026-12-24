import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useOutlet, useParams } from 'react-router';
import { ValidationError } from '@kazuguru/shared';
import { CourseFields, type CourseFieldValues } from '../components/CourseFields.tsx';
import { courseLook } from '../components/CourseLook.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { deleteCourse, setCourseArchived, updateCourse } from '../db/courses.ts';
import { useCourse, useMaterials, useTopics } from '../db/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';
import type { LookContext } from './CourseLookPicker.tsx';

/** "8 topics, 12 files" */
function contentText(topics: number, files: number): string {
  return `${topics} ${topics === 1 ? 'topic' : 'topics'}, ${files} ${files === 1 ? 'file' : 'files'}`;
}

/** C1, C6: rename, change the exam date, language, icon or colour, archive and delete a course. */
export function EditCourse() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const topics = useTopics(courseId);
  const materials = useMaterials(courseId);
  const navigate = useNavigate();
  const [values, setValues] = useState<CourseFieldValues | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const picked = useRef(false);

  // Fill the form once, when the course has loaded.
  useEffect(() => {
    if (course && values === null) {
      setValues({ name: course.name, exam_date: course.exam_date ?? '', language: course.language, look: courseLook(course) });
    }
  }, [course, values]);

  // The icon and colour picker, while open, takes the place of the form, which keeps what was typed.
  const picker = useOutlet(
    course && values
      ? ({
          look: values.look,
          name: values.name.trim() || course.name,
          detail: contentText(topics?.length ?? 0, materials?.length ?? 0),
          form: `/courses/${course.id}/edit`,
          onSave: (look) => {
            picked.current = true;
            setValues((v) => v && { ...v, look });
          },
        } satisfies LookContext)
      : undefined,
  );

  if (course === undefined) return null;
  if (course === null) return <CourseNotFound />;
  if (values === null) return null;
  if (picker) return picker;

  const coursePath = `/courses/${course.id}`;

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      const { look, ...fields } = values!;
      // A course made by an older app keeps the look the server gives it, unless one was chosen here.
      const chosen = picked.current || course!.icon ? look : {};
      await updateCourse(course!.id, { ...fields, exam_date: fields.exam_date || null, ...chosen });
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
