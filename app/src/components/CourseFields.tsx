import type { CourseLanguage } from '@kazuguru/shared';
import { formatDateLong } from '../lib/dates.ts';
import { openPicker } from '../lib/device.ts';
import { FieldError, FieldRow, FieldSheet } from './Field.tsx';
import { CalendarIcon, ChevronDownIcon, PencilIcon } from './Icons.tsx';

export interface CourseFieldValues {
  name: string;
  exam_date: string;
  language: CourseLanguage;
}

const LANGUAGES: Record<CourseLanguage, string> = {
  material: 'Same as my material',
  de: 'German',
  en: 'English',
};

/** Name, exam date and language as rows on one sheet (screen 45), shared by "Add course" and "Edit course". */
export function CourseFields(props: {
  values: CourseFieldValues;
  error: string | null;
  onChange: (values: CourseFieldValues) => void;
}) {
  const { values, error, onChange } = props;
  return (
    <FieldSheet>
      <FieldRow
        id="course-name"
        label="Name"
        mark={<PencilIcon />}
        invalid={!!error}
        below={error ? <FieldError id="course-name-error">{error}</FieldError> : undefined}
      >
        <input
          id="course-name"
          className="field-row-input"
          type="text"
          autoComplete="off"
          value={values.name}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'course-name-error' : undefined}
          onChange={(e) => onChange({ ...values, name: e.target.value })}
        />
      </FieldRow>
      <FieldRow
        id="course-date"
        label="Exam date, optional"
        mark={<CalendarIcon />}
        value={values.exam_date ? formatDateLong(values.exam_date) : <span className="field-row-empty">Not set</span>}
      >
        <input
          id="course-date"
          className="field-row-cover"
          type="date"
          value={values.exam_date}
          onClick={(e) => openPicker(e.currentTarget)}
          onChange={(e) => onChange({ ...values, exam_date: e.target.value })}
        />
      </FieldRow>
      <FieldRow
        id="course-language"
        label="Language of the exercises"
        mark={
          <span className="field-row-chevron">
            <ChevronDownIcon />
          </span>
        }
        value={LANGUAGES[values.language]}
      >
        <select
          id="course-language"
          className="field-row-cover"
          value={values.language}
          onChange={(e) => onChange({ ...values, language: e.target.value as CourseLanguage })}
        >
          {(Object.keys(LANGUAGES) as CourseLanguage[]).map((language) => (
            <option key={language} value={language}>
              {LANGUAGES[language]}
            </option>
          ))}
        </select>
      </FieldRow>
    </FieldSheet>
  );
}
