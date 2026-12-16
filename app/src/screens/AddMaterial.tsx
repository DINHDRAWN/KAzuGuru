import { useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ValidationError, type MaterialKind } from '@kazuguru/shared';
import { AlertIcon, CheckIcon, CloseIcon, FileIcon, PlusIcon } from '../components/Icons.tsx';
import { LATER } from '../components/Later.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { useCourse, useTopics } from '../db/hooks.ts';
import { addMaterials, fileProblem } from '../db/materials.ts';
import { useServerState } from '../sync/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';
import { KIND_LABELS } from './kinds.ts';

/** C2: files, what they are, and which of the user's topics they cover (screen 16). */
export function AddMaterial() {
  const { courseId } = useParams();
  const course = useCourse(courseId);
  const topics = useTopics(courseId);
  const server = useServerState();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState<MaterialKind>('script');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (course === undefined || topics === undefined) return null;
  if (course === null) return <CourseNotFound />;
  const coursePath = `/courses/${course.id}`;
  const away = server?.status === 'away';

  function toggleTopic(id: string | null) {
    setError('');
    if (id === null) return setTopicIds([]);
    setTopicIds((current) => (current.includes(id) ? current.filter((t) => t !== id) : [...current, id]));
  }

  async function add() {
    // SPEC, Offline use: uploading needs the server; the button explains why.
    if (away) return setError(LATER.needsServer);
    const ok = files.filter((f) => !fileProblem(f));
    if (ok.length === 0) return setError('Choose at least one PDF, image or text file.');
    setBusy(true);
    try {
      await addMaterials(course!.id, ok, kind, topicIds);
      navigate(`${coursePath}?tab=material`, { replace: true });
    } catch (e) {
      setBusy(false);
      if (e instanceof ValidationError) setError(e.message);
      else throw e;
    }
  }

  return (
    <SubScreen
      title="Add material"
      back={{ to: coursePath, label: 'Back to the course' }}
      footer={
        <>
          {error && (
            <div className="error" role="alert">
              <AlertIcon />
              {error}
            </div>
          )}
          <button type="button" className="btn btn-primary" onClick={add} disabled={busy}>
            {busy ? 'Adding…' : 'Add to course'}
          </button>
        </>
      }
    >
      <div>
        <h1 className="subpage-title">Add material</h1>
        <p className="subtitle">The AI reads only the files in this course.</p>
      </div>

      <input
        ref={input}
        type="file"
        multiple
        accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.markdown,application/pdf,image/png,image/jpeg,image/webp,text/plain,text/markdown"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const chosen = [...(e.target.files ?? [])];
          setFiles((current) => [...current, ...chosen.filter((f) => !current.some((c) => c.name === f.name && c.size === f.size))]);
          setError('');
          e.target.value = '';
        }}
      />
      <button type="button" className="drop-zone" onClick={() => input.current?.click()}>
        <PlusIcon />
        <span className="drop-zone-action">Choose files</span>
        <span className="drop-zone-hint">PDF, images, text</span>
      </button>

      {files.length > 0 && (
        <ul className="plain-list file-list" aria-label="Chosen files">
          {files.map((file) => {
            const problem = fileProblem(file);
            return (
              <li key={`${file.name}-${file.size}`} className="file-card">
                <FileIcon />
                <div className="file-card-main">
                  <span className="row-title-small">{file.name}</span>
                  <span className={problem ? 'row-detail error-text' : 'row-detail'}>{problem ?? 'Ready to add'}</span>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFiles((current) => current.filter((f) => f !== file))}
                >
                  <CloseIcon />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <section className="section" aria-labelledby="kind-title">
        <h2 id="kind-title" className="section-title">
          What is it?
        </h2>
        <div className="chips">
          {(Object.keys(KIND_LABELS) as MaterialKind[]).map((k) => (
            <Chip key={k} pressed={kind === k} onClick={() => setKind(k)}>
              {KIND_LABELS[k]}
            </Chip>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="topics-title">
        <h2 id="topics-title" className="section-title">
          Which topics does it cover?
        </h2>
        <div className="chips">
          <Chip pressed={topicIds.length === 0} onClick={() => toggleTopic(null)}>
            Whole course
          </Chip>
          {topics.map((topic) => (
            <Chip key={topic.id} pressed={topicIds.includes(topic.id)} onClick={() => toggleTopic(topic.id)}>
              {topic.name}
            </Chip>
          ))}
        </div>
        {topics.length === 0 && <p className="hint">This course has no topics yet. The pages are matched to topics you add later.</p>}
      </section>
    </SubScreen>
  );
}

/** A choice button as in the design: pressed ones show a check. */
export function Chip(props: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="chip" aria-pressed={props.pressed} onClick={props.onClick}>
      {props.pressed && <CheckIcon />}
      {props.children}
    </button>
  );
}
