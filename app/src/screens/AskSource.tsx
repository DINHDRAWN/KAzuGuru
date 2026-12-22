import { Link, useParams, useSearchParams } from 'react-router';
import { LeftIcon, RightIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { sourcePath } from '../components/Answer.tsx';
import { useCourse, useMessage, useShownSources } from '../db/hooks.ts';
import type { ShownSource } from '../db/messages.ts';
import { CourseNotFound } from './CourseNotFound.tsx';

/** A3 (screen 24): the source page of an answer, with the quoted passage highlighted. */
export function AskSource() {
  const { courseId, answerId, number } = useParams();
  const [params] = useSearchParams();
  const from = params.get('from') === 'saved' ? 'saved' : 'ask';
  const course = useCourse(courseId);
  const answer = useMessage(answerId);
  const sources = useShownSources(answer);

  if (course === undefined || answer === undefined || sources === undefined) return null;
  if (course === null || answer === null) return <CourseNotFound />;

  const backTo = from === 'saved' ? `/courses/${course.id}/answers/${answer.id}` : `/courses/${course.id}/ask/${answer.conversation_id}`;
  const index = sources.findIndex((s) => s.number === Number(number));
  const source = sources[index];
  const back = { to: backTo, label: 'Back to the answer' };

  if (!source) {
    return (
      <SubScreen title="Source" back={back}>
        <div className="empty-card">This source cannot be shown: its passage is not on the page.</div>
      </SubScreen>
    );
  }

  const file = source.material?.name ?? 'Source';
  const place = source.pageNumber !== null ? `Page ${source.pageNumber}, source ${index + 1} of ${sources.length}` : `Source ${index + 1} of ${sources.length}`;

  return (
    <SubScreen
      title={`${file}, ${place}`}
      back={back}
      action={
        <div className="source-heading">
          <h1 className="source-title">{file}</h1>
          <span className="subtitle">{place}</span>
        </div>
      }
      footer={
        <Link to={backTo} className="btn btn-primary">
          Back to the answer
        </Link>
      }
    >
      <SourcePageView sources={sources} index={index} pathOf={(n) => sourcePath(answer, n, from)} />
    </SubScreen>
  );
}

/** A3: a source's page with the quoted passage highlighted, and the way to the other sources. */
export function SourcePageView(props: { sources: ShownSource[]; index: number; pathOf: (number: number) => string }) {
  const { sources, index } = props;
  const source = sources[index]!;
  const file = source.material?.name ?? 'Source';
  const previous = sources[index - 1];
  const next = sources[index + 1];
  return (
    <>
        <article className="paper-page" aria-label={source.pageNumber !== null ? `${file}, page ${source.pageNumber}` : file}>
          {source.pageText !== null && source.at ? (
            <div className="paper-page-text">
              {source.pageText.slice(0, source.at.start)}
              <mark className="quote-mark">{source.pageText.slice(source.at.start, source.at.end)}</mark>
              {source.pageText.slice(source.at.end)}
            </div>
          ) : (
            <>
              <p className="paper-page-note">This page arrives on this device with the next sync. The quoted passage:</p>
              <div className="paper-page-text">
                <mark className="quote-mark">{source.quote}</mark>
              </div>
            </>
          )}
          {source.pageNumber !== null && <span className="paper-page-number">{source.pageNumber}</span>}
        </article>

        <nav className="pager" aria-label="Sources">
          {previous ? (
            <Link to={props.pathOf(previous.number)} className="btn btn-secondary pager-button" aria-label="Previous source" replace>
              <LeftIcon />
            </Link>
          ) : (
            <span className="pager-button" aria-hidden="true" />
          )}
          <span className="pager-count">
            Source {index + 1} of {sources.length}
          </span>
          {next ? (
            <Link to={props.pathOf(next.number)} className="btn btn-secondary pager-button" aria-label="Next source" replace>
              <RightIcon />
            </Link>
          ) : (
            <span className="pager-button" aria-hidden="true" />
          )}
        </nav>
    </>
  );
}
