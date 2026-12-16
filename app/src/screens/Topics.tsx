import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { ValidationError, type Topic } from '@kazuguru/shared';
import { AlertIcon, CloseIcon, PlusIcon, UpIcon } from '../components/Icons.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { useCourse, useTopics } from '../db/hooks.ts';
import { addTopic, deleteTopic, moveTopicUp, renameTopic, restoreTopic } from '../db/topics.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** How long Undo is offered after deleting a topic (C4). */
export const UNDO_MS = 10_000;

/** C4: the user's own topic list. Only the user adds, renames, reorders and deletes topics. */
export function Topics() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const topics = useTopics(courseId);
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const undoButton = useRef<HTMLButtonElement>(null);
  const newInput = useRef<HTMLInputElement>(null);
  const [note, showNote] = useLaterNote();

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  // The deleted row is gone; put the keyboard focus on Undo once the bar is there.
  useEffect(() => {
    if (undo) undoButton.current?.focus();
  }, [undo]);

  if (course === undefined || topics === undefined) return null;
  if (course === null) return <CourseNotFound />;

  async function add(event: FormEvent) {
    event.preventDefault();
    const submitted = newName;
    try {
      await addTopic(course!.id, submitted);
      // Clear the field only if nothing new was typed while saving.
      setNewName((current) => (current === submitted ? '' : current));
      setAddError(null);
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      setAddError(e.message);
    }
    newInput.current?.focus();
  }

  async function remove(topic: Topic) {
    await deleteTopic(topic.id);
    window.clearTimeout(undoTimer.current);
    setUndo({ id: topic.id, name: topic.name });
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
  }

  async function undoDelete() {
    if (!undo) return;
    window.clearTimeout(undoTimer.current);
    await restoreTopic(undo.id);
    setUndo(null);
    newInput.current?.focus();
  }

  return (
    <SubScreen
      title="Topics"
      back={{ to: `/courses/${course.id}`, label: 'Back to the course' }}
      footer={
        <>
          {undo && (
            <div className="undo-bar" role="status">
              <span>{undo.name} deleted</span>
              <button type="button" ref={undoButton} onClick={undoDelete} aria-label={`Undo deleting ${undo.name}`}>
                Undo
              </button>
            </div>
          )}
          <LaterNote note={note} id="topics-material-note" />
          <button
            type="button"
            className="btn btn-primary"
            aria-describedby="topics-material-note"
            onClick={() => showNote(LATER.material)}
          >
            Next: add material
          </button>
        </>
      }
    >
      <div>
        <h1 className="subpage-title">Topics</h1>
        <p className="subtitle">Only you add, rename or delete topics.</p>
      </div>

      <form className="field" onSubmit={add} noValidate>
        <label htmlFor="new-topic" className="field-label">
          New topic
        </label>
        <div className="input-row">
          <input
            id="new-topic"
            ref={newInput}
            className="input"
            type="text"
            autoComplete="off"
            value={newName}
            aria-invalid={addError ? true : undefined}
            aria-describedby={addError ? 'new-topic-error' : undefined}
            onChange={(e) => {
              setNewName(e.target.value);
              if (addError) setAddError(null);
            }}
          />
          <button type="submit" className="btn btn-primary btn-icon-start">
            <PlusIcon />
            Add
          </button>
        </div>
        {addError && (
          <div id="new-topic-error" className="error">
            <AlertIcon />
            {addError}
          </div>
        )}
      </form>

      {topics.length === 0 ? (
        <div className="topic-list">
          <p className="topics-empty">No topics yet</p>
        </div>
      ) : (
        <ul className="topic-list" aria-label={`Topics of ${course.name}`}>
          {topics.map((topic, index) => (
            <TopicRow key={topic.id} topic={topic} first={index === 0} onDelete={() => remove(topic)} />
          ))}
        </ul>
      )}
    </SubScreen>
  );
}

function TopicRow(props: { topic: Topic; first: boolean; onDelete: () => void }) {
  const { topic } = props;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(topic.name);
  const [error, setError] = useState<string | null>(null);
  const nameButton = useRef<HTMLButtonElement>(null);
  // Set once editing ends, so a blur that follows Escape or Enter does not save again.
  const finished = useRef(false);
  const inputId = `rename-${topic.id}`;

  function startEditing() {
    finished.current = false;
    setName(topic.name);
    setError(null);
    setEditing(true);
  }

  function stopEditing() {
    finished.current = true;
    setEditing(false);
    setError(null);
    requestAnimationFrame(() => nameButton.current?.focus());
  }

  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (finished.current) return;
    if (name === topic.name) return stopEditing();
    try {
      await renameTopic(topic.id, name);
      stopEditing();
    } catch (e) {
      if (!(e instanceof ValidationError)) throw e;
      setError(e.message);
    }
  }

  return (
    <li className="topic-row">
      {editing ? (
        <form className="topic-rename" onSubmit={save} noValidate>
          <label htmlFor={inputId} className="visually-hidden">
            New name for {topic.name}
          </label>
          <input
            id={inputId}
            className="input"
            type="text"
            autoComplete="off"
            autoFocus
            value={name}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${inputId}-error` : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                stopEditing();
              }
            }}
            onBlur={() => void save()}
          />
          {error && (
            <div id={`${inputId}-error`} className="error">
              <AlertIcon />
              {error}
            </div>
          )}
        </form>
      ) : (
        <button
          type="button"
          ref={nameButton}
          className="topic-name"
          aria-label={`Rename ${topic.name}`}
          onClick={startEditing}
        >
          {topic.name}
        </button>
      )}
      <button
        type="button"
        className="icon-button"
        aria-label={`Move ${topic.name} up`}
        disabled={props.first}
        onClick={() => moveTopicUp(topic.id)}
      >
        <UpIcon />
      </button>
      <button type="button" className="icon-button" aria-label={`Delete ${topic.name}`} onClick={props.onDelete}>
        <CloseIcon />
      </button>
    </li>
  );
}
