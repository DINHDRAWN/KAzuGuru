import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronIcon } from '../components/Icons.tsx';
import { LATER, LaterNote, useLaterNote } from '../components/Later.tsx';
import { TabScreen } from '../components/Screens.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { deviceKind, formatMegabytes, storageUsed } from '../lib/device.ts';
import { exportAllData } from '../lib/export.ts';
import { ServerAwayError } from '../sync/api.ts';
import { sync } from '../sync/engine.ts';
import { useServerState, useSession, useWaiting } from '../sync/hooks.ts';

export function Settings() {
  const [storage, setStorage] = useState<string>('…');
  const server = useServerState();
  const waiting = useWaiting();
  const session = useSession();
  const [sheet, setSheet] = useState<'logout' | 'delete' | null>(null);
  const [exportNote, setExportNote] = useState('');

  useEffect(() => {
    let active = true;
    storageUsed().then((bytes) => {
      if (active) setStorage(bytes === null ? 'Unknown' : formatMegabytes(bytes));
    });
    return () => {
      active = false;
    };
  }, []);

  const kind = deviceKind();

  return (
    <TabScreen title="Settings">
      <div className="card settings-group">
        {server?.status === 'away' ? (
          <Link to="/sync" className="settings-row">
            <span>Server</span>
            <span className="settings-value">Mini PC, not reachable</span>
          </Link>
        ) : (
          <div className="settings-row">
            <span>Server</span>
            <span className="settings-value">{server?.status === 'connected' ? 'Mini PC, connected' : 'Connecting…'}</span>
          </div>
        )}
        <LaterRow label="AI spending" message={LATER.aiSpending} kind="link" />
        <Link to="/settings/activity" className="settings-row">
          Activity
          <ChevronIcon />
        </Link>
        <div className="settings-row">
          <span>Storage on this {kind}</span>
          <span className="settings-value">{storage}</span>
        </div>
      </div>

      <div className="card settings-group">
        <div className="settings-item">
          <div className="settings-row">
            <span>Export all data</span>
            <button
              type="button"
              className="btn btn-text"
              aria-describedby="export-note"
              onClick={async () => {
                await exportAllData();
                setExportNote('Saved as a JSON file in your downloads.');
              }}
            >
              Export
            </button>
          </div>
          <p className="note" id="export-note" role="status">
            {exportNote}
          </p>
        </div>
        <div className="settings-row">
          <span>Account{session?.login ? `: ${session.login}` : ''}</span>
          <button type="button" className="btn btn-text" onClick={() => setSheet('logout')}>
            Log out
          </button>
        </div>
        <div className="settings-row">
          <span>Delete account and data</span>
          <button type="button" className="btn btn-text btn-danger" onClick={() => setSheet('delete')}>
            Delete
          </button>
        </div>
      </div>

      <LogoutSheet open={sheet === 'logout'} waiting={waiting?.count ?? 0} kind={kind} onClose={() => setSheet(null)} />
      <DeleteAccountSheet open={sheet === 'delete'} login={session?.login ?? ''} onClose={() => setSheet(null)} />
    </TabScreen>
  );
}

/** G5: logging out removes the app's data from this device; waiting changes are named first. */
function LogoutSheet(props: { open: boolean; waiting: number; kind: string; onClose: () => void }) {
  const { waiting, kind } = props;
  const changes = waiting === 1 ? '1 change' : `${waiting} changes`;
  return (
    <Sheet
      open={props.open}
      title={waiting > 0 ? `Log out with ${changes} not sent?` : 'Log out?'}
      text={
        waiting > 0
          ? `${waiting === 1 ? 'It has' : 'They have'} not reached the server yet and will be lost. Everything else stays on your mini PC.`
          : `KAzuGuru's data is removed from this ${kind}. It stays on your mini PC.`
      }
      onClose={props.onClose}
    >
      <button type="button" className="btn btn-primary" autoFocus onClick={props.onClose}>
        Stay logged in
      </button>
      <button type="button" className={waiting > 0 ? 'btn btn-secondary btn-danger' : 'btn btn-secondary'} onClick={() => sync.logout()}>
        {waiting > 0 ? `Log out and lose ${changes}` : 'Log out'}
      </button>
    </Sheet>
  );
}

/** SPEC, Privacy: delete the account and all data. The login name must be typed to confirm. */
function DeleteAccountSheet(props: { open: boolean; login: string; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = typed.trim().toLowerCase() === props.login.toLowerCase() && props.login !== '';

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await sync.deleteAccount(typed.trim());
    } catch (e) {
      setBusy(false);
      setError(e instanceof ServerAwayError ? 'The server cannot be reached. Try again when you are online.' : 'Deleting did not work.');
    }
  }

  return (
    <Sheet
      open={props.open}
      title="Delete your account and all data?"
      text="Courses, topics and the activity log are deleted on the mini PC and on this device. This cannot be undone."
      onClose={() => {
        setTyped('');
        setError('');
        props.onClose();
      }}
    >
      <div className="field">
        <label htmlFor="confirm-login" className="field-label">
          Type your login name to confirm
        </label>
        <input
          id="confirm-login"
          className="input"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
      </div>
      <button type="button" className="btn btn-primary" onClick={props.onClose}>
        Keep my account
      </button>
      <button type="button" className="btn btn-secondary btn-danger" disabled={!matches || busy} onClick={remove}>
        {busy ? 'Deleting…' : 'Delete everything'}
      </button>
    </Sheet>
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
