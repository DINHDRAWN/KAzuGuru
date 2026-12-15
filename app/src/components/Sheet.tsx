import { useEffect, useId, useRef, type ReactNode } from 'react';

/** A modal sheet from the bottom of the screen, like "Hand in now?". Escape closes it. */
export function Sheet(props: { open: boolean; title: string; text: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open && !dialog.open) dialog.showModal();
    if (!props.open && dialog.open) dialog.close();
  }, [props.open]);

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
              {props.title}
            </h2>
            <p className="sheet-text">{props.text}</p>
          </div>
          <div className="sheet-actions">{props.children}</div>
        </div>
      )}
    </dialog>
  );
}
