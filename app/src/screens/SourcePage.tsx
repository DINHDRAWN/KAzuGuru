import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ChatIcon, LeftIcon, RightIcon } from '../components/Icons.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { useCourse, useMaterial, usePage } from '../db/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';
import { KIND_LABELS } from './kinds.ts';

/** C5: an original page inside the app (screen 32), with links back to its exercises later. */
export function SourcePage() {
  const { courseId, materialId, pageNumber } = useParams();
  const n = Math.max(1, Number(pageNumber) || 1);
  const course = useCourse(courseId);
  const material = useMaterial(materialId);
  const page = usePage(materialId, n);
  const [note, showNote] = useLaterNote();
  const [imageFailed, setImageFailed] = useState<string | null>(null);

  if (course === undefined || material === undefined || page === undefined) return null;
  if (course === null || material === null) return <CourseNotFound />;

  const base = `/courses/${course.id}/materials/${material.id}/pages`;
  const total = material.page_count;

  return (
    <SubScreen
      title={`${material.name}, page ${n}`}
      back={{ to: `/courses/${course.id}?tab=material`, label: 'Back to the course' }}
      action={
        <div className="source-heading">
          <span className="source-title">{material.name}</span>
          <span className="subtitle">
            {course.name}, {KIND_LABELS[material.kind].toLowerCase()}
          </span>
        </div>
      }
      footer={
        <>
          <LaterNote note={note} id="ask-page-note" />
          <button type="button" className="btn btn-primary" aria-describedby="ask-page-note" onClick={() => showNote(LATER.ask)}>
            <ChatIcon />
            Ask about this page
          </button>
        </>
      }
    >
      <h1 className="visually-hidden">
        {material.name}, page {n}
      </h1>
      <article className="paper-page" aria-label={`${material.name}, page ${n}`}>
        {page === null ? (
          <p className="paper-page-note">This page is still being read.</p>
        ) : page.has_image && imageFailed !== page.id ? (
          <img
            className="paper-page-image"
            src={`/api/pages/${page.id}/image`}
            alt={page.text ? `Page ${n}: ${page.text.slice(0, 300)}` : `Page ${n}`}
            onError={() => setImageFailed(page.id)}
          />
        ) : (
          <>
            {page.has_image && <p className="paper-page-note">The image of this page can be shown when your mini PC is reachable.</p>}
            <div className="paper-page-text">{page.text || 'This page has no text.'}</div>
          </>
        )}
        <span className="paper-page-number">{n}</span>
      </article>

      <nav className="pager" aria-label="Pages">
        {n > 1 ? (
          <Link to={`${base}/${n - 1}`} className="btn btn-secondary pager-button" aria-label="Previous page" replace>
            <LeftIcon />
          </Link>
        ) : (
          <span className="pager-button" aria-hidden="true" />
        )}
        <span className="pager-count">
          {n} of {total}
        </span>
        {n < total ? (
          <Link to={`${base}/${n + 1}`} className="btn btn-secondary pager-button" aria-label="Next page" replace>
            <RightIcon />
          </Link>
        ) : (
          <span className="pager-button" aria-hidden="true" />
        )}
      </nav>

      <section className="section" aria-labelledby="page-exercises">
        <h2 id="page-exercises" className="section-title">
          Exercises from this page
        </h2>
        <div className="empty-card">Exercises made from this page appear here.</div>
      </section>
    </SubScreen>
  );
}
