import { Link } from 'react-router';
import type { Material, Summary } from '@kazuguru/shared';
import { useMissingPages } from '../db/hooks.ts';
import { continueSummary, stopSummary } from '../db/summaries.ts';
import { useServerState } from '../sync/hooks.ts';
import { ChevronIcon, DocumentIcon } from './Icons.tsx';
import { LATER, LaterNote, useLaterNote } from './Later.tsx';

/** All entries of a summary. */
export function summaryEntries(summary: Summary) {
  return summary.sections.flatMap((s) => s.entries);
}

/** The terms of a summary, for flashcards (S7). */
export function summaryTerms(summary: Summary) {
  return summaryEntries(summary).filter((e) => e.term !== null);
}

/** "Slides 2.pdf" or "3 files". */
export function summaryFiles(summary: Summary, materials: Material[]): string {
  if (summary.material_ids.length === 1) return materials.find((m) => m.id === summary.material_ids[0])?.name ?? '1 file';
  return `${summary.material_ids.length} files`;
}

/** "38 terms", "24 points" or "1 term". */
export function summaryCount(summary: Summary): string {
  const entries = summaryEntries(summary);
  const terms = entries.length > 0 && entries.every((e) => e.term !== null);
  const unit = terms ? 'term' : 'point';
  return `${entries.length} ${unit}${entries.length === 1 ? '' : 's'}`;
}

export function summaryPath(summary: Summary, from: 'ask' | 'saved'): string {
  return `/courses/${summary.course_id}/summaries/${summary.id}${from === 'saved' ? '?from=saved' : ''}`;
}

/**
 * S2, S5, S6 (screen 36): a summary in the conversation. While it is written: which pages are being
 * read, and Stop. Then a card that opens it. Stopped, or with pages missing: Continue.
 */
export function SummaryCard({ summary, materials }: { summary: Summary; materials: Material[] }) {
  const files = summaryFiles(summary, materials);
  if (summary.status === 'writing') {
    return (
      <section className="card summary-card" aria-label={summary.title}>
        <div className="summary-card-head">
          <DocumentIcon size={22} />
          <span className="summary-card-text">
            <span className="summary-card-title">{summary.title}</span>
            <span className="summary-card-detail">
              {files} · {summary.pages_total} {summary.pages_total === 1 ? 'page' : 'pages'}
            </span>
          </span>
        </div>
        <SummaryProgress summary={summary} />
      </section>
    );
  }
  return (
    <section className="card summary-card" aria-label={summary.title}>
      <Link to={summaryPath(summary, 'ask')} className="summary-card-head summary-card-link">
        <DocumentIcon size={22} />
        <span className="summary-card-text">
          <span className="summary-card-title">{summary.title}</span>
          <span className="summary-card-detail">
            {files} · {summaryCount(summary)}
            {summaryEntries(summary).length > 0 && ', each with its source'}
          </span>
        </span>
        <ChevronIcon />
      </Link>
      <SummaryNotes summary={summary} />
    </section>
  );
}

/** "Reading pages 41–80 of 112", a progress bar and Stop (S2). */
export function SummaryProgress({ summary }: { summary: Summary }) {
  const share = summary.pages_total > 0 ? Math.min(1, summary.pages_read / summary.pages_total) : 0;
  return (
    <div className="summary-progress">
      <div
        className="progress"
        role="progressbar"
        aria-label="Pages read"
        aria-valuemin={0}
        aria-valuemax={summary.pages_total}
        aria-valuenow={summary.pages_read}
      >
        <span style={{ width: `${share * 100}%` }} />
      </div>
      <div className="summary-progress-row">
        <span role="status">
          {summary.reading_from !== null && summary.reading_to !== null ? (
            <>
              Reading pages{' '}
              <b className="mono">
                {summary.reading_from === summary.reading_to ? summary.reading_from : `${summary.reading_from}–${summary.reading_to}`}
              </b>{' '}
              of {summary.pages_total}
            </>
          ) : (
            <>
              <b className="mono">{summary.pages_read}</b> of {summary.pages_total} pages read
            </>
          )}
        </span>
        <button type="button" className="btn-link" onClick={() => void stopSummary(summary.id)}>
          Stop
        </button>
      </div>
      <p className={summary.error ? 'summary-card-note error-text' : 'summary-card-note'}>
        {summary.error ?? 'You can close the app. Your server keeps working.'}
      </p>
    </div>
  );
}

/** Stopped, failed or with missing pages: what is missing, and how to get it (S2, S6). */
export function SummaryNotes({ summary }: { summary: Summary }) {
  const missing = useMissingPages(summary);
  const server = useServerState();
  const [note, showNote] = useLaterNote();
  const noteId = `summary-note-${summary.id}`;
  const again = (label: string) => (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        aria-describedby={noteId}
        onClick={() => (server?.status === 'away' ? showNote(LATER.summaryNeedsServer) : void continueSummary(summary.id))}
      >
        {label}
      </button>
      <LaterNote note={note} id={noteId} />
    </>
  );

  if (summary.status === 'stopped') {
    return (
      <div className="summary-card-notes">
        <p className="summary-card-note">
          Stopped after {summary.pages_read} of {summary.pages_total} pages. The finished part is kept.
        </p>
        {again('Continue')}
      </div>
    );
  }
  if (summary.status === 'failed') {
    return (
      <div className="summary-card-notes">
        <p className="summary-card-note error-text">{summary.error ?? 'The summary could not be written.'}</p>
        {again('Try again')}
      </div>
    );
  }
  if (summary.missing_pages.length > 0) {
    return (
      <div className="summary-card-notes">
        <p className="summary-card-note">
          These pages could not be read, so the summary has nothing from them: {missing?.join('; ')}.
        </p>
        {again('Read these pages again')}
      </div>
    );
  }
  return null;
}
