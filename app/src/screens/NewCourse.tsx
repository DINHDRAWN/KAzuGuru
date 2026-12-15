import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ValidationError } from '@kazuguru/shared';
import { CourseFields, type CourseFieldValues } from '../components/CourseFields.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { createCourse } from '../db/courses.ts';
import { requestPersistentStorage } from '../lib/device.ts';

export function NewCourse() {
  const navigate = useNavigate();
  const [values, setValues] = useState<CourseFieldValues>({ name: '', exam_date: '', language: 'material' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const course = await createCourse({ ...values, exam_date: values.exam_date || null });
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
