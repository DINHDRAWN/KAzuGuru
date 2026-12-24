import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ValidationError } from '@kazuguru/shared';
import { FieldError, FieldRow, FieldSheet } from '../components/Field.tsx';
import { PencilIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { deleteExam, renameExam } from '../db/exams.ts';
import { deleteSet, renameSet, setTitle } from '../db/exercises.ts';
import { useCourse, useExam, usePracticeExercises, useRunResults, useSet } from '../db/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** M6: rename a mock exam, or delete it with its questions and results after a warning. */
export function EditExam() {
  const { courseId, examId } = useParams();
  const course = useCourse(courseId);
  const exam = useExam(examId);
  const results = useRunResults(examId);
  const navigate = useNavigate();

  if (course === undefined || exam === undefined || results === undefined) return null;
  if (course === null || exam === null) return <CourseNotFound />;

  const questions = count(exam.exercise_ids.length, 'question', 'questions');
  const gone =
    results.length === 0
      ? `Its ${questions} are removed.`
      : `Its ${questions} and ${results.length === 1 ? 'its result' : `all ${results.length} results`} are removed, also from your topic scores and repetition.`;

  return (
    <EditTitle
      heading="Edit mock exam"
      deleteLabel="Delete mock exam"
      initial={exam.title}
      back={`/courses/${course.id}/exams/${exam.id}`}
      warning={`${gone} This cannot be undone.`}
      onSave={(title) => renameExam(exam.id, title)}
      onDelete={async () => {
        // Leave first, so this screen does not show "not found" for a moment.
        navigate(`/courses/${course.id}?tab=exams`, { replace: true });
        await deleteExam(exam.id);
      }}
    />
  );
}

/** E11: rename a set of exercises, or delete it with its exercises after a warning. */
export function EditSet() {
  const { courseId, setId } = useParams();
  const course = useCourse(courseId);
  const set = useSet(setId);
  const exercises = usePracticeExercises(courseId, setId);
  const navigate = useNavigate();

  if (course === undefined || set === undefined || exercises === undefined) return null;
  if (course === null || set === null || set.kind !== 'practice') return <CourseNotFound />;

  const what = set.from_summary_id ? count(exercises.length, 'card', 'cards') : count(exercises.length, 'exercise', 'exercises');
  return (
    <EditTitle
      heading="Edit exercises"
      deleteLabel={set.from_summary_id ? 'Delete these flashcards' : 'Delete these exercises'}
      initial={setTitle(set)}
      back={`/courses/${course.id}/sets/${set.id}`}
      warning={`Its ${what} and your answers to them are removed, also from your topic scores and repetition. This cannot be undone.`}
      onSave={(title) => renameSet(set.id, title)}
      onDelete={async () => {
        navigate(`/courses/${course.id}?tab=sets`, { replace: true });
        await deleteSet(set.id);
      }}
    />
  );
}

function EditTitle(props: {
  heading: string;
  deleteLabel: string;
  initial: string;
  back: string;
  warning: ReactNode;
  onSave: (title: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const [title, setTitleText] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await props.onSave(title);
      navigate(props.back, { replace: true });
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      setError(e.message);
      document.getElementById('title')?.focus();
    }
  }

  return (
    <SubScreen
      title={props.heading}
      back={{ to: props.back, label: 'Back' }}
      footer={
        <button type="submit" form="edit-title" className="btn btn-primary">
          Save
        </button>
      }
    >
      <h1 className="subpage-title">{props.heading}</h1>
      <form id="edit-title" className="form" onSubmit={save} noValidate>
        <FieldSheet>
          <FieldRow
            id="title"
            label="Title"
            mark={<PencilIcon />}
            invalid={!!error}
            below={error ? <FieldError id="title-error">{error}</FieldError> : undefined}
          >
            <input
              id="title"
              className="field-row-input"
              type="text"
              autoComplete="off"
              value={title}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'title-error' : undefined}
              onChange={(e) => {
                setTitleText(e.target.value);
                if (error) setError(null);
              }}
            />
          </FieldRow>
        </FieldSheet>
      </form>

      <section className="danger-zone" aria-label="Delete">
        <button type="button" className="btn btn-text btn-danger" onClick={() => setConfirmDelete(true)}>
          {props.deleteLabel}
        </button>
      </section>

      <Sheet open={confirmDelete} title={`Delete ${props.initial}?`} text={props.warning} onClose={() => setConfirmDelete(false)}>
        <button type="button" className="btn btn-primary" autoFocus onClick={() => setConfirmDelete(false)}>
          Keep it
        </button>
        <button type="button" className="btn btn-secondary btn-danger" onClick={() => void props.onDelete()}>
          Delete
        </button>
      </Sheet>
    </SubScreen>
  );
}
