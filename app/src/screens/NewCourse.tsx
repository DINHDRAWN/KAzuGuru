import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useOutlet } from 'react-router';
import { ValidationError } from '@kazuguru/shared';
import { CourseFields, type CourseFieldValues } from '../components/CourseFields.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { createCourse, newCourseColor } from '../db/courses.ts';
import { requestPersistentStorage } from '../lib/device.ts';
import type { LookContext } from './CourseLookPicker.tsx';

export function NewCourse() {
  const navigate = useNavigate();
  const [values, setValues] = useState<CourseFieldValues>({
    name: '',
    exam_date: '',
    language: 'material',
    look: { icon: 'book', color: 'blue' },
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const picked = useRef(false);

  // C6: a new course starts with the book and the first colour that no other course uses.
  useEffect(() => {
    void newCourseColor().then((color) => {
      if (!picked.current) setValues((v) => ({ ...v, look: { ...v.look, color } }));
    });
  }, []);

  // The icon and colour picker, while open, takes the place of the form, which keeps what was typed.
  const picker = useOutlet({
    look: values.look,
    name: values.name.trim() || 'New course',
    detail: 'No topics yet',
    form: '/courses/new',
    onSave: (look) => {
      picked.current = true;
      setValues((v) => ({ ...v, look }));
    },
  } satisfies LookContext);
  if (picker) return picker;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { look, ...fields } = values;
      const course = await createCourse({ ...fields, exam_date: fields.exam_date || null, ...look });
      void requestPersistentStorage();
      navigate(`/courses/${course.id}`, { replace: true });
    } catch (e) {
      setSaving(false);
      if (e instanceof ValidationError) {
        setError(e.message);
        document.getElementById('course-name')?.focus();
      } else throw e;
    }
  }

  return (
    <SubScreen
      title="Add course"
      back={{ to: '/courses', label: 'Back to courses' }}
      footer={
        <button type="submit" form="new-course" className="btn btn-primary">
          Add course
        </button>
      }
    >
      <h1 className="subpage-title">Add course</h1>
      <form id="new-course" className="form" onSubmit={submit} noValidate>
        <CourseFields
          values={values}
          error={error}
          onChange={(v) => {
            setValues(v);
            if (error) setError(null);
          }}
        />
      </form>
    </SubScreen>
  );
}
