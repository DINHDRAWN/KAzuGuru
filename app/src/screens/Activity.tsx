import { Fragment, useEffect, useLayoutEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router';
import type { ActivityEntry } from '@kazuguru/shared';
import { BackIcon } from '../components/Icons.tsx';
import { listActivity } from '../db/activity.ts';
import { deviceId } from '../db/db.ts';
import { formatClock, todayLocal } from '../lib/dates.ts';
import { useSession } from '../sync/hooks.ts';

/**
 * L7: the log of all devices and the server as plain text in a terminal window. One line per
 * entry, newest at the bottom, problems in red. New entries appear while it is open, and it
 * scrolls along unless the user has scrolled up.
 */
export function Activity() {
  const entries = useLiveQuery(() => listActivity(), []);
  const session = useSession();
  const log = useRef<HTMLElement>(null);
  const followBottom = useRef(true);

  useEffect(() => {
    document.title = 'Activity · KAzuGuru';
  }, []);

  useLayoutEffect(() => {
    const el = log.current;
    if (el && followBottom.current) el.scrollTop = el.scrollHeight;
  }, [entries]);

  const me = deviceId();
  const deviceLabel = (e: ActivityEntry) =>
    e.device_id === null ? 'server' : (e.device_name ?? (e.device_id === me ? (session?.deviceName ?? 'this device') : 'device'));

  let lastDay = '';
  return (
    <div className="terminal-screen">
      <header className="terminal-header">
        <Link to="/settings" aria-label="Back to settings" className="icon-link">
          <BackIcon />
        </Link>
        <h1 className="terminal-title">Activity</h1>
      </header>
      <main
        ref={log}
        className="terminal"
        role="log"
        aria-label="Activity log"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          followBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
      >
        {entries?.map((entry) => {
          const day = todayLocal(new Date(entry.happened_at));
          const heading = day !== lastDay ? <div className="terminal-date"># {day}</div> : null;
          lastDay = day;
          return (
            <Fragment key={entry.id}>
              {heading}
              <div className={entry.is_problem ? 'terminal-line terminal-problem' : 'terminal-line'}>
                <span className="terminal-time">{formatClock(entry.happened_at, true)}</span>
                <span className="terminal-device">{deviceLabel(entry)}</span>
                <span className="terminal-text">
                  {entry.is_problem && <span className="visually-hidden">Problem: </span>}
                  {entry.detail ? `${entry.event}: ${entry.detail}` : entry.event}
                </span>
              </div>
            </Fragment>
          );
        })}
        {entries && entries.length === 0 && <div className="terminal-date"># nothing logged yet</div>}
        <div className="terminal-cursor" aria-hidden="true" />
      </main>
    </div>
  );
}
