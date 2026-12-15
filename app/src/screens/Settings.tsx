import { useEffect, useState, type ReactNode } from 'react';
import { ChevronIcon } from '../components/Icons.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { TabScreen } from '../components/Screens.tsx';
import { deviceKind, formatMegabytes, storageUsed } from '../lib/device.ts';

export function Settings() {
  const [storage, setStorage] = useState<string>('…');

  useEffect(() => {
    let active = true;
    storageUsed().then((bytes) => {
      if (active) setStorage(bytes === null ? 'Unknown' : formatMegabytes(bytes));
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <TabScreen title="Settings">
      <div className="card settings-group">
        <div className="settings-row">
          <span>Server</span>
          <span className="settings-value">Not set up yet</span>
        </div>
        <LaterRow label="AI spending" message={LATER.aiSpending} kind="link" />
        <LaterRow label="Activity" message={LATER.activity} kind="link" />
        <div className="settings-row">
          <span>Storage on this {deviceKind()}</span>
          <span className="settings-value">{storage}</span>
        </div>
      </div>

      <div className="card settings-group">
        <LaterRow label="Export all data" action="Export" message={LATER.export} />
        <LaterRow label="Account" action="Log out" message={LATER.account} />
        <LaterRow label="Delete account and data" action="Delete" message={LATER.account} danger />
      </div>
    </TabScreen>
  );
}

/** A Settings row whose feature comes in a later milestone. */
function LaterRow(props: { label: string; message: string; kind?: 'link'; action?: string; danger?: boolean }) {
  const [note, showNote] = useLaterNote();
  const noteId = `note-${props.label.replace(/\W+/g, '-').toLowerCase()}`;
  let row: ReactNode;
  if (props.kind === 'link') {
    row = (
      <button type="button" className="settings-row" aria-describedby={noteId} onClick={() => showNote(props.message)}>
        {props.label}
        <ChevronIcon />
      </button>
    );
  } else {
    row = (
      <div className="settings-row">
        <span>{props.label}</span>
        <button
          type="button"
          className={props.danger ? 'btn btn-text btn-danger' : 'btn btn-text'}
          aria-describedby={noteId}
          onClick={() => showNote(props.message)}
        >
          {props.action}
        </button>
      </div>
    );
  }
  return (
    <div className="settings-item">
      {row}
      <LaterNote note={note} id={noteId} />
    </div>
  );
}
