import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';
import { newId, ValidationError, type Material, type Message } from '@kazuguru/shared';
import { AnswerBlock, QuestionBubble } from '../components/Answer.tsx';
import { ChevronIcon, DocumentIcon, SendIcon } from '../components/Icons.tsx';
import { LATER } from '../components/Later.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { useConversation, useCourse, useMaterials, useTicked, useTopics } from '../db/hooks.ts';
import { askQuestion, setTicked } from '../db/messages.ts';
import { useServerState } from '../sync/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** Opening Ask starts a new conversation. "Ask about this page" passes ?file= and ?page=. */
export function AskNew() {
  const { courseId } = useParams();
  const location = useLocation();
  const [id] = useState(newId);
  return <Navigate to={`/courses/${courseId}/ask/${id}${location.search}`} replace />;
}

/** Files that can be asked about: processed, with pages. */
function askable(materials: Material[]): Material[] {
  return materials.filter((m) => m.status === 'ready' && m.page_count > 0);
}

/**
 * Ask (screens 22, 23, 25): the files to answer from, ideas to start, then the conversation with
 * numbered sources (A1–A7).
 */
export function Ask() {
  const { courseId, conversationId } = useParams();
  const [params] = useSearchParams();
  const course = useCourse(courseId);
  const allMaterials = useMaterials(courseId);
  const topics = useTopics(courseId);
  const messages = useConversation(conversationId);
  const stored = useTicked(courseId);
  const server = useServerState();
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [filesOpen, setFilesOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [problem, setProblem] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const problemId = useId();

  const pageFile = params.get('file');
  const pageId = params.get('page');
  const count = messages?.length ?? 0;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  if (course === undefined || allMaterials === undefined || topics === undefined || messages === undefined || stored === undefined) {
    return null;
  }
  if (course === null) return <CourseNotFound />;

  const materials = askable(allMaterials);
  const known = new Set(materials.map((m) => m.id));
  // "Ask about this page" ticks only its file; otherwise the last choice, or all files.
  const ticked = (chosen ?? (pageFile && known.has(pageFile) ? [pageFile] : stored ?? materials.map((m) => m.id))).filter((id) =>
    known.has(id),
  );

  function choose(ids: string[]) {
    setChosen(ids);
    void setTicked(course!.id, ids);
  }

  async function send(text: string, materialIds = ticked) {
    setProblem('');
    // SPEC, Offline use: a new question needs the server; the button explains why.
    if (server?.status === 'away') return setProblem(LATER.askNeedsServer);
    if (materials.length === 0) return setProblem('Add material to this course first. Questions are answered from your files.');
    try {
      await askQuestion({ courseId: course!.id, conversationId: conversationId!, text, materialIds, pageId: pageId ?? null });
      setQuestion('');
    } catch (error) {
      if (error instanceof ValidationError) return setProblem(error.message);
      throw error;
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send(question);
  }

  const started = messages.length > 0;
  const back = { to: `/courses/${course.id}`, label: 'Back to the course' };
  const title = (
    <div className="ask-heading">
      <h1 className="ask-title">Ask</h1>
      <span className="subtitle">{course.name}</span>
    </div>
  );

  return (
    <SubScreen
      title="Ask"
      back={back}
      action={
        <>
          {title}
          {started ? (
            <button type="button" className="files-button" onClick={() => setFilesOpen(true)} aria-haspopup="dialog">
              <DocumentIcon />
              {ticked.length} of {materials.length} files
            </button>
          ) : (
            <Link to={`/courses/${course.id}/saved`} className="header-action">
              Saved
            </Link>
          )}
        </>
      }
      footer={
        <form className="ask-form" onSubmit={onSubmit}>
          <label htmlFor="question" className="field-label">
            Your question
          </label>
          <div className="ask-input-row">
            <input
              id="question"
              className="input"
              value={question}
              autoComplete="off"
              aria-describedby={problemId}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button type="submit" className="btn btn-primary send-button" aria-label="Send question">
              <SendIcon />
            </button>
          </div>
          <p id={problemId} className="note" role="status">
            {problem}
          </p>
        </form>
      }
    >
      {!started ? (
        <Start
          materials={materials}
          ticked={ticked}
          onChange={choose}
          ideas={ideas(topics.map((t) => t.name), materials.filter((m) => ticked.includes(m.id)))}
          onIdea={(text) => void send(text)}
          courseId={course.id}
        />
      ) : (
        <Conversation
          messages={messages}
          materials={materials}
          waiting={server?.status === 'away'}
          onSearchAll={(q) => {
            const all = materials.map((m) => m.id);
            choose(all);
            void send(q.text, all);
          }}
          onTryAgain={(q) => void send(q.text, q.material_ids.filter((id) => known.has(id)))}
        />
      )}
      <div ref={end} />
      {filesOpen && (
        <FilesDialog materials={materials} ticked={ticked} onChange={choose} onClose={() => setFilesOpen(false)} />
      )}
    </SubScreen>
  );
}

/** Ideas to start, made from the user's own topics and files, without the AI. */
function ideas(topics: string[], files: Material[]): string[] {
  const result: string[] = [];
  if (topics[0]) result.push(`Summarise ${topics[0]} in five points`);
  if (topics[1] ?? topics[0]) result.push(`What do I need to know about ${topics[1] ?? topics[0]}?`);
  if (files[0]) result.push(`Explain the hardest terms in ${files[0].name}`);
  return result;
}

function FileChecks(props: { materials: Material[]; ticked: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="card">
      {props.materials.map((file) => {
        const on = props.ticked.includes(file.id);
        return (
          <button
            key={file.id}
            type="button"
            className="check-row"
            aria-pressed={on}
            onClick={() => props.onChange(on ? props.ticked.filter((id) => id !== file.id) : [...props.ticked, file.id])}
          >
            <span className="check-box" aria-hidden="true">
              {on && '✓'}
            </span>
            <span className="check-label">{file.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function Start(props: {
  materials: Material[];
  ticked: string[];
  onChange: (ids: string[]) => void;
  ideas: string[];
  onIdea: (text: string) => void;
  courseId: string;
}) {
  if (props.materials.length === 0) {
    return (
      <div className="section ask-start">
        <div className="empty-card">Questions are answered from your files. Add material to this course first; it can be asked about once it is ready.</div>
        <Link to={`/courses/${props.courseId}/material/new`} className="btn btn-secondary">
          Add material
        </Link>
      </div>
    );
  }
  return (
    <div className="ask-start">
      <section className="section" aria-labelledby="ask-files">
        <div className="section-head">
          <h2 id="ask-files" className="section-title">
            Answer from these files
          </h2>
          <span className="count-muted" role="status">
            {props.ticked.length}/{props.materials.length}
          </span>
        </div>
        <FileChecks materials={props.materials} ticked={props.ticked} onChange={props.onChange} />
      </section>
      {props.ideas.length > 0 && (
        <section className="section" aria-labelledby="ask-ideas">
          <h2 id="ask-ideas" className="section-title">
            Ideas to start
          </h2>
          <ul className="card plain-list">
            {props.ideas.map((idea) => (
              <li key={idea}>
                <button type="button" className="idea-row" onClick={() => props.onIdea(idea)}>
                  {idea}
                  <ChevronIcon />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Conversation(props: {
  messages: Message[];
  materials: Material[];
  waiting: boolean;
  onSearchAll: (question: Message) => void;
  onTryAgain: (question: Message) => void;
}) {
  const questions = props.messages.filter((m) => m.role === 'user');
  const answers = new Map(props.messages.filter((m) => m.role === 'assistant' && m.reply_to).map((m) => [m.reply_to!, m]));
  return (
    <div className="ask-conversation">
      {questions.map((question) => {
        const answer = answers.get(question.id);
        return (
          <div key={question.id} className="ask-turn">
            <QuestionBubble text={question.text} />
            {answer ? (
              <AnswerBlock
                answer={answer}
                question={question}
                materials={props.materials}
                from="ask"
                onSearchAll={props.onSearchAll}
                onTryAgain={props.onTryAgain}
              />
            ) : (
              <p className="ask-thinking" role="status">
                {props.waiting ? 'Waiting for your mini PC. The question is sent when it is reachable.' : 'Looking through your files…'}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** "3 of 4 files": the files for the next question. */
function FilesDialog(props: { materials: Material[]; ticked: string[]; onChange: (ids: string[]) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
    >
      <div className="sheet-body">
        <div>
          <h2 id={titleId} className="sheet-title">
            Answer from these files
          </h2>
          <p className="sheet-text">The next question is answered only from the files ticked here.</p>
        </div>
        <FileChecks materials={props.materials} ticked={props.ticked} onChange={props.onChange} />
        <div className="sheet-actions">
          <button type="button" className="btn btn-primary" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
