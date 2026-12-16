import { useState } from 'react';
import { LaptopIcon, OfflineIcon, PhoneIcon, RetryIcon, ServerIcon } from '../components/Icons.tsx';
import { SubScreen } from '../components/Screens.tsx';
import { deviceKind } from '../lib/device.ts';
import { formatWhen } from '../lib/dates.ts';
import { sync } from '../sync/engine.ts';
import { useServerState, useWaiting } from '../sync/hooks.ts';

/** Server not reachable: what waits on this device and when the server was last reached. */
export function Sync() {
  const server = useServerState();
  const waiting = useWaiting();
  const [trying, setTrying] = useState(false);
  if (!server || !waiting) return null;

  const kind = deviceKind();
  const away = server.status === 'away';

  async function tryAgain() {
    setTrying(true);
    try {
      await sync.retryNow();
    } finally {
      setTrying(false);
    }
  }

  return (
    <SubScreen title="Sync" back={{ to: '/', label: 'Back to home' }}>
      <h1 className="subpage-title">Sync</h1>
      <div>
        <h2 className="sync-heading">{away ? 'Server cannot be reached' : 'Server reached'}</h2>
        <p className="subtitle">
          {away
            ? `You can keep studying. Your changes wait on this ${kind}.`
            : waiting.count > 0
              ? 'Your changes are being sent.'
              : 'All changes are on the server.'}
        </p>
      </div>
      <div className="card">
        <div className="sync-row">
          <div className="sync-row-main">
            {kind === 'phone' ? <PhoneIcon /> : <LaptopIcon />}
            <div>
              <div className="row-title-small">This {kind}</div>
              <div className="row-detail">
                {waiting.lastChangeAt ? `Changed ${formatWhen(waiting.lastChangeAt)}` : 'No changes waiting'}
              </div>
            </div>
          </div>
          <div className="row-margin">
            {waiting.count}
            <span className="visually-hidden"> {waiting.count === 1 ? 'change' : 'changes'} waiting</span>
          </div>
        </div>
        <div className="sync-row">
          <div className="sync-row-main">
            <ServerIcon />
            <div>
              <div className="row-title-small">Server</div>
              <div className="row-detail">
                {server.lastReachedAt ? `Last reached ${formatWhen(server.lastReachedAt)}` : 'Not reached yet'}
              </div>
            </div>
          </div>
          <div className="row-margin sync-mark">
            {away ? <OfflineIcon size={22} /> : null}
            <span className="visually-hidden">{away ? 'not reachable' : 'reachable'}</span>
          </div>
        </div>
      </div>
      {away && (
        <button type="button" className="btn btn-primary btn-large" onClick={tryAgain} disabled={trying}>
          <RetryIcon />
          {trying ? 'Trying…' : 'Try again'}
        </button>
      )}
    </SubScreen>
  );
}
