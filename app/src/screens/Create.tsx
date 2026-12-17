import { useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { MAX_SET_SIZE, ValidationError, type Difficulty, type ExerciseType } from '@kazuguru/shared';
import { CloseIcon } from '../components/Icons.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { useCourse, useMaterials, useTopics } from '../db/hooks.ts';
import { createSet } from '../db/exercises.ts';
import { useServerState } from '../sync/hooks.ts';
import { Chip } from './AddMaterial.tsx';
import { CourseNotFound } from './CourseNotFound.tsx';

export const TYPE_LABELS: Record<ExerciseType, string> = {
  multiple_choice: 'Multiple choice',
  numeric: 'Numeric',
  open_text: 'Open text',
  code: 'Code',
};

const DIFFICULTY_LABELS: Record<Difficulty, string> = { easy: 'Easy', exam: 'Exam level', hard: 'Hard' };

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/** E1 (screen 18): what to create. The AI reads only the ticked files. */
export function Create() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const topics = useTopics(courseId);
  const materials = useMaterials(courseId);
  const server = useServerState();
  const navigate = useNavigate();
  const [note, showNote] = useLaterNote();
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [fileIds, setFileIds] = useState<string[] | null>(null);
  const [types, setTypes] = useState<ExerciseType[]>(['multiple_choice', 'open_text']);
  const [difficulty, setDifficulty] = useState<Difficulty>('exam');
  const [count, setCount] = useState(10);
  const [problem, setProblem] = useState('');
  const problemId = useId();

  if (course === undefined || topics === undefined || materials === undefined) return null;
  if (course === null) return <CourseNotFound />;

  const ready = materials.filter((m) => m.status === 'ready' && m.page_count > 0);
  const ticked = (fileIds ?? ready.map((m) => m.id)).filter((id) => ready.some((m) => m.id === id));

  async function create() {
    setProblem('');
    // SPEC, Offline use: creating needs the server; the button explains why.
    if (server?.status === 'away') return setProblem(LATER.createNeedsServer);
    try {
      const id = await createSet({ courseId: course!.id, topicIds, materialIds: ticked, types, difficulty, count });
      navigate(`/courses/${course!.id}/sets/${id}`, { replace: true });
    } catch (error) {
      if (error instanceof ValidationError) return setProblem(error.message);
      throw error;
    }
  }

  return (
    <div className="screen">
      <header className="create-header">
        <h1 className="subpage-title">Create</h1>
        <Link to={`/courses/${course.id}`} className="icon-link" aria-label="Close">
          <CloseIcon />
        </Link>
      </header>
      <main className="screen-main create-main">
        <div className="segmented" role="group" aria-label="What to create">
          <button type="button" aria-pressed="true">
            Exercises
          </button>
          <button type="button" aria-pressed="false" aria-describedby="create-note" onClick={() => showNote(LATER.mockExam)}>
            Mock exam
          </button>
        </div>
        <LaterNote note={note} id="create-note" />

        {ready.length === 0 ? (
          <div className="empty-card">Exercises are made from your files. Add material to this course first; it can be used once it is ready.</div>
        ) : (
          <>
            {topics.length > 0 && (
              <section className="section" aria-labelledby="create-topics">
                <div>
                  <h2 id="create-topics" className="create-heading">
                    Topics
                  </h2>
                  <p className="section-note">{topicIds.length === 0 ? 'None ticked: the whole course.' : ' '}</p>
                </div>
                <div className="chips">
                  {topics.map((t) => (
                    <Chip key={t.id} pressed={topicIds.includes(t.id)} onClick={() => setTopicIds(toggle(topicIds, t.id))}>
                      {t.name}
                    </Chip>
                  ))}
                </div>
              </section>
            )}
            <section className="section" aria-labelledby="create-files">
              <div>
                <h2 id="create-files" className="create-heading">
                  Material
                </h2>
                <p className="section-note">The AI reads only what you tick.</p>
              </div>
              <div className="chips">
                {ready.map((m) => (
                  <Chip key={m.id} pressed={ticked.includes(m.id)} onClick={() => setFileIds(toggle(ticked, m.id))}>
                    {m.name.replace(/\.[a-z0-9]+$/i, '')}
                  </Chip>
                ))}
              </div>
            </section>
            <section className="section" aria-labelledby="create-types">
              <h2 id="create-types" className="create-heading">
                Question types
              </h2>
              <div className="chips">
                {(Object.keys(TYPE_LABELS) as ExerciseType[]).map((t) => (
                  <Chip key={t} pressed={types.includes(t)} onClick={() => setTypes(toggle(types, t))}>
                    {TYPE_LABELS[t]}
                  </Chip>
                ))}
              </div>
            </section>
            <section className="section" aria-labelledby="create-difficulty">
              <h2 id="create-difficulty" className="create-heading">
                Difficulty
              </h2>
              <div className="chips" role="group" aria-labelledby="create-difficulty">
                {(Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map((d) => (
                  <Chip key={d} pressed={difficulty === d} onClick={() => setDifficulty(d)}>
                    {DIFFICULTY_LABELS[d]}
                  </Chip>
                ))}
              </div>
            </section>
            <div className="count-row">
              <span className="create-heading" id="create-count">
                Number of exercises
              </span>
              <div className="stepper" role="group" aria-labelledby="create-count">
                <button type="button" aria-label="Fewer" disabled={count <= 1} onClick={() => setCount(Math.max(1, count - 1))}>
                  −
                </button>
                <output aria-live="polite">{count}</output>
                <button type="button" aria-label="More" disabled={count >= MAX_SET_SIZE} onClick={() => setCount(Math.min(MAX_SET_SIZE, count + 1))}>
                  +
                </button>
              </div>
            </div>
          </>
        )}
      </main>
      {ready.length > 0 && (
        <footer className="screen-footer create-footer">
          <p className="note">Every question is checked before you see it.</p>
          <button type="button" className="btn btn-primary" aria-describedby={problemId} onClick={() => void create()}>
            Create {count} {count === 1 ? 'exercise' : 'exercises'}
          </button>
          <p id={problemId} className="note error-text" role="status">
            {problem}
          </p>
        </footer>
      )}
    </div>
  );
}
