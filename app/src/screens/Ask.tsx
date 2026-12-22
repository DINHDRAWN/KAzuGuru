import { useEffect, useId, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { newId, ValidationError, type Material, type Message, type Summary } from '@kazuguru/shared';
import { AnswerBlock, QuestionBubble } from '../components/Answer.tsx';
import { ChatIcon, ChevronDownIcon, ChevronIcon, DocumentIcon, SendIcon } from '../components/Icons.tsx';
import { LATER } from '../components/Later.tsx';
import { useConversation, useConversationSummaries, useCourse, useMaterials, useTicked, useTopics } from '../db/hooks.ts';
import { SummaryCard } from '../components/Summary.tsx';
import { askQuestion, setTicked } from '../db/messages.ts';
import { useServerState } from '../sync/hooks.ts';

/**
 * A9: Ask is a panel over the course. `/courses/:id/ask` (also "Ask about this page", with ?file=
 * and ?page=) starts a new conversation. A link that passes { returnBack: true } gets back to
 * where it was when the panel closes; otherwise the course stays.
 */
export function AskNew() {
  const { courseId } = useParams();
  const location = useLocation();
  const [id] = useState(newId);
  return <Navigate to={`/courses/${courseId}/ask/${id}${location.search}`} replace state={location.state as AskState} />;
}

/**
 * The conversation of one visit to a course (A9): closing and reopening the panel keeps it, a new
 * visit starts a new one. A visit is one entry in the browser history, so Back to the course keeps it too.
 */
export function visitConversation(courseId: string, historyKey: string, preset?: string): string {
  const key = `kazuguru-ask-visit:${courseId}:${historyKey}`;
  if (preset) sessionStorage.setItem(key, preset);
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = newId();
    sessionStorage.setItem(key, id);
  }
  return id;
}

type AskState = { returnBack?: boolean } | null;

/** Files that can be asked about: processed, with pages. */
function askable(materials: Material[]): Material[] {
  return materials.filter((m) => m.status === 'ready' && m.page_count > 0);
}

/**
 * Ask (screens 42, 22–25): a sheet over the course with the files to answer from, ideas to start,
 * then the conversation with numbered sources (A1–A7, A9).
 */
export function AskPanel() {
  const { courseId, conversationId } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const course = useCourse(courseId);
  const allMaterials = useMaterials(courseId);
  const topics = useTopics(courseId);
  const messages = useConversation(conversationId);
  const summaries = useConversationSummaries(conversationId);
  const stored = useTicked(courseId);
  const server = useServerState();
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [filesOpen, setFilesOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [problem, setProblem] = useState('');
  const [full, setFull] = useState(false);
  const [drag, setDrag] = useState<{ start: number; dy: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const problemId = useId();

  const pageFile = params.get('file');
  const pageId = params.get('page');
  const count = (messages?.length ?? 0) + (summaries?.length ?? 0);
  const loaded =
    course !== undefined && allMaterials !== undefined && topics !== undefined && messages !== undefined && summaries !== undefined && stored !== undefined;

  useEffect(() => {
    const element = dialog.current;
    if (!loaded || !element || element.open) return;
    element.showModal();
    // The keyboard opens with the panel (DESIGN, Patterns).
    input.current?.focus();
  }, [loaded]);

  useEffect(() => {
    if (count > 0) {
      end.current?.scrollIntoView({ block: 'end' });
      setFull(true);
    }
  }, [count]);

  if (!loaded) return null;
  if (course === null) return null;

  const materials = askable(allMaterials);
  const known = new Set(materials.map((m) => m.id));
  // "Ask about this page" ticks only its file; otherwise the last choice, or all files.
  const ticked = (chosen ?? (pageFile && known.has(pageFile) ? [pageFile] : stored ?? materials.map((m) => m.id))).filter((id) =>
    known.has(id),
  );

  function close() {
    if ((location.state as AskState)?.returnBack) return void navigate(-1);
    // Opened from a link: the course comes back with this conversation for its visit.
    navigate(`/courses/${course!.id}`, { replace: true, state: { askConversation: conversationId }, preventScrollReset: true });
  }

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

  // Dragging the grab handle or the header: up fills the screen, down closes the panel.
  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('a, button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ start: event.clientY, dy: 0 });
  }
  function onPointerMove(event: PointerEvent<HTMLElement>) {
    if (drag) setDrag({ start: drag.start, dy: event.clientY - drag.start });
  }
  function onPointerUp() {
    if (!drag) return;
    if (drag.dy > 96) close();
    else if (drag.dy < -24) setFull(true);
    setDrag(null);
  }

  const started = messages.length > 0;
  const filesButton = (
    <button type="button" className="files-button" onClick={() => setFilesOpen(true)} aria-haspopup="dialog">
      <DocumentIcon />
      {ticked.length} of {materials.length} files
    </button>
  );

  return (
    <dialog
      ref={dialog}
      className="ask-panel"
      data-full={full}
      aria-labelledby={titleId}
      style={drag && drag.dy > 0 ? { transform: `translateY(${drag.dy}px)` } : undefined}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="ask-panel-top" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => setDrag(null)}>
        <div className="grab-handle" aria-hidden="true" />
        <header className="ask-panel-header">
          <div className="ask-heading">
            <h2 id={titleId} className="ask-panel-title">
              Ask
            </h2>
            <span className="subtitle">{course.name}</span>
          </div>
          {started ? (
            filesButton
          ) : (
            <Link to={`/courses/${course.id}/saved`} className="header-action">
              Saved
            </Link>
          )}
          <button type="button" className="icon-link" aria-label="Close Ask" onClick={close}>
            <ChevronDownIcon />
          </button>
        </header>
      </div>
      <div className="ask-panel-body" onScroll={(event) => event.currentTarget.scrollTop > 8 && setFull(true)}>
        {!started ? (
          <Start
            materials={materials}
            filesButton={filesButton}
            ideas={ideas(topics.map((t) => t.name), materials.filter((m) => ticked.includes(m.id)))}
            onIdea={(text) => void send(text)}
            courseId={course.id}
          />
        ) : (
          <Conversation
            messages={messages}
            summaries={summaries!}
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
      </div>
      <form className="ask-panel-form" onSubmit={onSubmit}>
        <label htmlFor="question" className="visually-hidden">
          Your question
        </label>
        <div className="ask-bar ask-bar-input">
          <input
            ref={input}
            id="question"
            className="ask-bar-field"
            value={question}
            placeholder="Ask about this course"
            autoComplete="off"
            aria-describedby={problemId}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <button type="submit" className="ask-bar-send" aria-label="Send question">
            <SendIcon />
          </button>
        </div>
        <p id={problemId} className="note" role="status">
          {problem}
        </p>
      </form>
      {filesOpen && (
        <FilesDialog materials={materials} ticked={ticked} onChange={choose} onClose={() => setFilesOpen(false)} />
      )}
    </dialog>
  );
}

/** The Ask bar at the bottom of the course screen (screen 17). It opens the panel for this visit. */
export function AskBar({ courseId }: { courseId: string }) {
  const location = useLocation();
  const preset = (location.state as { askConversation?: string } | null)?.askConversation;
  const conversation = visitConversation(courseId, location.key, preset);
  return (
    <Link
      to={`/courses/${courseId}/ask/${conversation}`}
      state={{ returnBack: true }}
      preventScrollReset
      className="ask-bar"
    >
      <ChatIcon />
      <span className="ask-bar-text">Ask about this course</span>
      <span className="ask-bar-send" aria-hidden="true">
        <SendIcon />
      </span>
    </Link>
  );
}

/** Ideas to start, made from the user's own topics and files, without the AI. */
function ideas(topics: string[], files: Material[]): string[] {
  const result: string[] = [];
  // S1: a summary of a file.
  if (files[0]) result.push(`All terms and definitions in ${files[0].name}`);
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
  filesButton: ReactNode;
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
      <div className="ask-start-files">{props.filesButton}</div>
      {props.ideas.length > 0 && (
        <section className="section" aria-labelledby="ask-ideas">
          <h3 id="ask-ideas" className="section-title">
            Ideas to start
          </h3>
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
  summaries: Summary[];
  materials: Material[];
  waiting: boolean;
  onSearchAll: (question: Message) => void;
  onTryAgain: (question: Message) => void;
}) {
  const questions = props.messages.filter((m) => m.role === 'user');
  const answers = new Map(props.messages.filter((m) => m.role === 'assistant' && m.reply_to).map((m) => [m.reply_to!, m]));
  // S1: a question that wants a summary gets one instead of an answer.
  const summaries = new Map(props.summaries.map((s) => [s.reply_to, s]));
  return (
    <div className="ask-conversation">
      {questions.map((question) => {
        const answer = answers.get(question.id);
        const summary = summaries.get(question.id);
        return (
          <div key={question.id} className="ask-turn">
            <QuestionBubble text={question.text} />
            {summary ? (
              <SummaryCard summary={summary} materials={props.materials} />
            ) : answer ? (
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
                {props.waiting ? 'Waiting for your server. The question is sent when it is reachable.' : 'Looking through your files…'}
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
