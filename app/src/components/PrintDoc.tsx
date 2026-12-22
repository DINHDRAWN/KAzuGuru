import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { metaLine, sourcePlace, type ExportDoc } from '../lib/exportDoc.ts';
import { printPage } from '../lib/share.ts';

/*
 * X1 (screen 39): the page that is printed or saved as a PDF. It is in the page only for the
 * print style sheet, which hides the app and shows this on white. AI text is rendered as text.
 */

let current: ExportDoc | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Puts the export on the print page and opens the print dialog once it is rendered. */
export function printDoc(doc: ExportDoc): void {
  current = doc;
  for (const listener of listeners) listener();
  requestAnimationFrame(() => requestAnimationFrame(() => printPage(doc.title)));
}

/** A CSS string for the page footer, from the course name. */
function cssString(text: string): string {
  return `"${text.replace(/[\\"]/g, (c) => `\\${c}`).replace(/[\n\r\f]/g, ' ')}"`;
}

export function PrintHost() {
  const doc = useSyncExternalStore(subscribe, () => current);
  if (!doc) return null;
  return createPortal(
    <div className="print-doc">
      <style>{`@page { @bottom-left { content: ${cssString(`KAzuGuru · ${doc.course}`)}; } }`}</style>
      <h1 className="print-title">{doc.title}</h1>
      <p className="print-meta">{metaLine(doc)}</p>
      {doc.sections.map((section, i) => (
        <section key={i}>
          {section.heading && <h2 className="print-heading">{section.heading}</h2>}
          {section.entries.map((entry, j) => (
            <p key={j} className="print-entry">
              {entry.term && (
                <>
                  <b>{entry.term}</b> –{' '}
                </>
              )}
              {entry.parts.map((part, k) =>
                typeof part === 'number' ? (
                  <sup key={k} className="print-number">
                    {' '}
                    {part}
                  </sup>
                ) : (
                  part
                ),
              )}
            </p>
          ))}
        </section>
      ))}
      {doc.sources.length > 0 && (
        <section>
          <h2 className="print-heading">Sources</h2>
          <ol className="print-sources">
            {doc.sources.map((source) => (
              <li key={source.number} value={source.number}>
                {sourcePlace(source)}: “{source.quote}”
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>,
    document.body,
  );
}
