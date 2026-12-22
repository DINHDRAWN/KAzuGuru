import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { makeFlashcards } from '../db/flashcards.ts';
import { endSession, sessionKey } from '../lib/practiceSession.ts';
import { ExportSheet } from '../components/ExportSheet.tsx';
import { CardsIcon, ExportIcon } from '../components/Icons.tsx';
import { summaryCsv, summaryExport } from '../db/exports.ts';
import type { Summary } from '@kazuguru/shared';
import { SubScreen } from '../components/Screens.tsx';
import { summaryCount, summaryFiles, summaryPath, summaryTerms, SummaryNotes, SummaryProgress } from '../components/Summary.tsx';
import { useCourse, useMaterials, useShownSources, useSummary } from '../db/hooks.ts';
import { CourseNotFound } from './CourseNotFound.tsx';
import { SourcePageView } from './AskSource.tsx';

function backOf(summary: Summary, from: string | null) {
  return from === 'saved'
    ? { to: `/courses/${summary.course_id}/saved`, label: 'Back to saved answers' }
    : { to: `/courses/${summary.course_id}/ask/${summary.conversation_id}`, label: 'Back to Ask' };
}

function sourcePathOf(summary: Summary, number: number, from: string | null) {
  return `/courses/${summary.course_id}/summaries/${summary.id}/sources/${number}${from === 'saved' ? '?from=saved' : ''}`;
}

/**
 * S5 (screen 37): a summary as its own page, readable offline. Sections with terms and short
 * texts; each entry's source numbers stand in the margin and open the source page. Rule 4: only
 * sources whose quote is on its page are shown, and an entry without one is left out.
 */
export function SummaryPage() {
  const { courseId, summaryId } = useParams();
  const [params] = useSearchParams();
  const from = params.get('from');
  const course = useCourse(courseId);
  const summary = useSummary(summaryId);
  const materials = useMaterials(courseId);
  const sources = useShownSources(summary);
  const [exporting, setExporting] = useState(false);
  const navigate = useNavigate();

  if (course === undefined || summary === undefined || materials === undefined || sources === undefined) return null;
  if (course === null || summary === null) return <CourseNotFound />;

  const shown = new Set(sources.map((s) => s.number));
  const sections = summary.sections
    .map((section) => ({
      heading: section.heading,
      entries: section.entries
        .map((entry) => ({ ...entry, sources: entry.sources.filter((n) => shown.has(n)) }))
        .filter((entry) => entry.sources.length > 0),
    }))
    .filter((section) => section.entries.length > 0);
  const hasEntries = sections.length > 0;
  const terms = summaryTerms(summary).filter((e) => e.sources.some((n) => shown.has(n))).length;
  const openExport = () => setExporting(true);

  return (
    <SubScreen
      title={summary.title}
      back={backOf(summary, from)}
      action={
        <div className="ask-heading">
          <h1 className="ask-title">{summary.title}</h1>
          <span className="subtitle">
            {summaryFiles(summary, materials)} · {summaryCount(summary)}
          </span>
        </div>
      }
      after={
        hasEntries && (
          <button type="button" className="icon-link icon-button" aria-label="Export summary" aria-haspopup="dialog" onClick={openExport}>
            <ExportIcon size={24} />
          </button>
        )
      }
      footer={
        hasEntries && (
          <div className="summary-actions">
            <button type="button" className="btn btn-secondary" aria-haspopup="dialog" onClick={openExport}>
              <ExportIcon />
              Export
            </button>
            {terms > 0 && (
              // S7: one tap, without AI; also offline.
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  void makeFlashcards(summary).then((setId) => {
                    // A new round: cards never tried first, then those not known yet.
                    endSession(sessionKey(summary.course_id, setId));
                    navigate(`/courses/${summary.course_id}/practice?set=${setId}`);
                  })
                }
              >
                <CardsIcon />
                Practise {terms} {terms === 1 ? 'card' : 'cards'}
              </button>
            )}
          </div>
        )
      }
    >
      {summary.status === 'writing' && (
        <div className="card summary-card">
          <SummaryProgress summary={summary} />
        </div>
      )}
      {summary.status !== 'writing' && <SummaryNotes summary={summary} />}
      {sections.length === 0 && summary.status !== 'writing' && (
        <div className="empty-card">The ticked files have nothing for this summary.</div>
      )}
      {sections.map((section, i) => (
        <section key={i} className="section summary-section" aria-label={section.heading}>
          <h2 className="section-title">{section.heading}</h2>
          <ul className="card plain-list">
            {section.entries.map((entry, j) => (
              <li key={j} className="summary-row">
                <div className="summary-row-main">
                  {entry.term && <span className="summary-term">{entry.term}</span>}
                  <span className="summary-text">{entry.text}</span>
                </div>
                <div className="summary-margin">
                  {entry.sources.map((n) => (
                    <Link key={n} to={sourcePathOf(summary, n, from)} className="summary-number" aria-label={`Source ${n}`}>
                      {n}
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <ExportSheet
        open={exporting}
        onClose={() => setExporting(false)}
        subtitle={`${summary.title}, with sources`}
        doc={() => summaryExport(summary)}
        flashcards={{ count: terms, csv: () => summaryCsv(summary) }}
      />
    </SubScreen>
  );
}

/** A source of a summary: its page with the quoted passage highlighted (S3, A3). */
export function SummarySource() {
  const { courseId, summaryId, number } = useParams();
  const [params] = useSearchParams();
  const from = params.get('from');
  const course = useCourse(courseId);
  const summary = useSummary(summaryId);
  const sources = useShownSources(summary);

  if (course === undefined || summary === undefined || sources === undefined) return null;
  if (course === null || summary === null) return <CourseNotFound />;

  const back = { to: summaryPath(summary, from === 'saved' ? 'saved' : 'ask'), label: 'Back to the summary' };
  const index = sources.findIndex((s) => s.number === Number(number));
  const source = sources[index];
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
        <Link to={back.to} className="btn btn-primary">
          Back to the summary
        </Link>
      }
    >
      <SourcePageView sources={sources} index={index} pathOf={(n) => sourcePathOf(summary, n, from)} />
    </SubScreen>
  );
}
