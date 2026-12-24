/**
 * A practice session: its order of exercises and the attempt of each, kept on this device while
 * the app is closed, so practice continues where it stopped.
 */
export interface PracticeSession {
  ids: string[];
  attempts: Record<string, string>;
  /** Set when the session belongs to one set of exercises. */
  setId?: string | null;
  updatedAt?: string;
}

const PREFIX = 'kazuguru-practice:';

export function sessionKey(courseId: string, setId: string | null): string {
  return `${PREFIX}${courseId}:${setId ?? 'all'}`;
}

export function loadSession(key: string): PracticeSession | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as PracticeSession) : null;
  } catch {
    return null;
  }
}

export function saveSession(key: string, session: PracticeSession): void {
  try {
    localStorage.setItem(key, JSON.stringify({ ...session, updatedAt: new Date().toISOString() }));
  } catch {
    // Without storage the session lasts until the page is closed.
  }
}

export function endSession(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing kept.
  }
}

/** The latest practice of a course that is not finished, and where it continues. */
export function unfinishedSession(courseId: string): { key: string; query: string; done: number; total: number; next: number } | null {
  let best: { key: string; session: PracticeSession } | null = null;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(`${PREFIX}${courseId}:`)) continue;
      const session = loadSession(key);
      if (!session || session.ids.length === 0) continue;
      // A practice of yesterday's due exercises is over: today has its own.
      const due = /:due-(\d{4}-\d{2}-\d{2})$/.exec(key);
      if (due && due[1] !== todayKey()) continue;
      const done = session.ids.filter((id) => session.attempts[id]).length;
      if (done === 0 || done >= session.ids.length) continue;
      if (!best || (session.updatedAt ?? '') > (best.session.updatedAt ?? '')) best = { key, session };
    }
  } catch {
    return null;
  }
  if (!best) return null;
  const { key, session } = best;
  const setPart = key.slice(`${PREFIX}${courseId}:`.length);
  const done = session.ids.filter((id) => session.attempts[id]).length;
  const scope =
    setPart === 'all'
      ? ''
      : setPart.startsWith('topics-')
        ? `topics=${setPart.slice(7)}&`
        : setPart.startsWith('due-')
          ? 'due=1&'
          : `set=${setPart}&`;
  return {
    key,
    query: `${scope}n=`,
    done,
    total: session.ids.length,
    next: session.ids.findIndex((id) => !session.attempts[id]) + 1,
  };
}

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * E11: when the user taps to practise a set again: a round that was left halfway continues;
 * otherwise a new one starts. Returns where to go.
 */
export function practiseSet(courseId: string, setId: string): string {
  const key = sessionKey(courseId, setId);
  const session = loadSession(key);
  const next = session ? session.ids.findIndex((id) => !session.attempts[id]) : -1;
  if (session && next > 0) return `/courses/${courseId}/practice?set=${setId}&n=${next + 1}`;
  endSession(key);
  return `/courses/${courseId}/practice?set=${setId}`;
}
