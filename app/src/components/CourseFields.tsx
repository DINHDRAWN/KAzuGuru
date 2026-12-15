import type { CourseLanguage } from '@kazuguru/shared';
import { AlertIcon } from './Icons.tsx';

export interface CourseFieldValues {
  name: string;
  exam_date: string;
  language: CourseLanguage;
}

/** Name, exam date and language, shared by "Add course" and "Edit course". */
export function CourseFields(props: {
  values: CourseFieldValues;
  error: string | null;
  onChange: (values: CourseFieldValues) => void;
}) {
  const { values, error, onChange } = props;
  return (
    <>
      <div className="field">
        <label htmlFor="course-name" className="field-label">
          Name
        </label>
        <input
          id="course-name"
          className="input"
          type="text"
          autoComplete="off"
          value={values.name}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'course-name-error' : 'course-name-hint'}
          onChange={(e) => onChange({ ...values, name: e.target.value })}
        />
        {error ? (
          <div id="course-name-error" className="error">
            <AlertIcon />
            {error}
          </div>
        ) : (
          <div id="course-name-hint" className="hint">
            Any module at your university
          </div>
        )}
      </div>
      <div className="field">
        <label htmlFor="course-date" className="field-label">
          Exam date, optional
        </label>
        <input
          id="course-date"
          className="input"
          type="date"
          value={values.exam_date}
          aria-describedby="course-date-hint"
          onChange={(e) => onChange({ ...values, exam_date: e.target.value })}
        />
        <div id="course-date-hint" className="hint">
          You can add or change it later
        </div>
      </div>
      <div className="field">
        <label htmlFor="course-language" className="field-label">
          Language of the exercises
        </label>
        <select
          id="course-language"
          className="input"
          value={values.language}
          onChange={(e) => onChange({ ...values, language: e.target.value as CourseLanguage })}
        >
          <option value="material">Same as my material</option>
          <option value="de">German</option>
          <option value="en">English</option>
        </select>
      </div>
    </>
  );
}
