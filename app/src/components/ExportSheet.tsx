import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { fileName, toMarkdown, toPlainText, type ExportDoc } from '../lib/exportDoc.ts';
import { copyText, saveTextFile } from '../lib/share.ts';
import { CardsIcon, ChevronIcon, CopyIcon, DocumentIcon, HashIcon } from './Icons.tsx';
import { printDoc } from './PrintDoc.tsx';

/**
 * Export (screen 38): PDF, Markdown, flashcards (only for a summary with terms) and Copy text.
 * Everything is made on this device and works offline (X5).
 */
export function ExportSheet(props: {
  open: boolean;
  onClose: () => void;
  /** "This answer, with sources" or "Terms and definitions, with sources" */
  subtitle: string;
  doc: () => Promise<ExportDoc>;
  flashcards?: { count: number; csv: () => Promise<{ name: string; content: string }> };
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [status, setStatus] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open && !dialog.open) {
      setStatus('');
      dialog.showModal();
    }
    if (!props.open && dialog.open) dialog.close();
  }, [props.open]);

  async function run(action: () => Promise<void>) {
    setStatus('');
    try {
      await action();
    } catch {
      setStatus('This export did not work. Try again.');
    }
  }

  const pdf = () =>
    run(async () => {
      const doc = await props.doc();
      props.onClose();
      printDoc(doc);
    });
  const markdown = () =>
    run(async () => {
      const doc = await props.doc();
      await saveTextFile(fileName(doc.title, 'md'), 'text/markdown', toMarkdown(doc));
      props.onClose();
    });
  const cards = () =>
    run(async () => {
      const file = await props.flashcards!.csv();
      await saveTextFile(file.name, 'text/csv', file.content);
      props.onClose();
    });
  const copy = () =>
    run(async () => {
      const doc = await props.doc();
      setStatus((await copyText(toPlainText(doc))) ? 'Copied. Paste it anywhere.' : 'This device does not allow copying here.');
    });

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
      {props.open && (
        <div className="sheet-body">
          <div>
            <h2 id={titleId} className="sheet-title">
              Export
            </h2>
            <p className="sheet-text">{props.subtitle}</p>
          </div>
          <ul className="card plain-list">
            <ExportRow icon={<DocumentIcon size={22} />} title="PDF" detail="Save to Files, print or send" onClick={() => void pdf()} />
            <ExportRow icon={<HashIcon size={22} />} title="Markdown" detail="For Notion, Obsidian or OneNote" onClick={() => void markdown()} />
            {props.flashcards && props.flashcards.count > 0 && (
              <ExportRow
                icon={<CardsIcon size={22} />}
                title="Flashcards"
                detail={`${props.flashcards.count} ${props.flashcards.count === 1 ? 'card' : 'cards'} for Anki or Quizlet (.csv)`}
                onClick={() => void cards()}
              />
            )}
            <ExportRow icon={<CopyIcon size={22} />} title="Copy text" detail="Sources come as notes at the end" onClick={() => void copy()} />
          </ul>
          <p className="note" role="status">
            {status}
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" onClick={props.onClose}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

function ExportRow(props: { icon: ReactNode; title: string; detail: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" className="export-row" onClick={props.onClick}>
        <span className="export-icon">{props.icon}</span>
        <span className="export-text">
          <span className="export-title">{props.title}</span>
          <span className="export-detail">{props.detail}</span>
        </span>
        <ChevronIcon />
      </button>
    </li>
  );
}
