import type { LoginRequest, OutboxEntry, PullResponse, PushResponse, SessionInfo } from '@kazuguru/shared';
import { apiFetch, IS_APP, setAppToken } from '../lib/client.ts';

/** The server could not be reached, or did not answer properly. */
export class ServerAwayError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'ServerAwayError';
  }
}

/** The server needs a (new) login: the session ended, for example after a new password (G3). */
export class LoginRequiredError extends Error {
  constructor() {
    super('login required');
    this.name = 'LoginRequiredError';
  }
}

/** The server does not know the record (yet). */
export class NotFoundError extends Error {
  constructor() {
    super('not found');
    this.name = 'NotFoundError';
  }
}

/** Someone created the account in the meantime; log in instead. */
export class AccountExistsError extends Error {
  constructor() {
    super('account exists');
    this.name = 'AccountExistsError';
  }
}

export class WrongLoginError extends Error {
  constructor() {
    super('wrong login or password');
    this.name = 'WrongLoginError';
  }
}

const TIMEOUT_MS = 15_000;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(path, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...init,
      headers: init.body ? { 'content-type': 'application/json', ...init.headers } : init.headers,
    });
  } catch {
    throw new ServerAwayError('server not reachable');
  }
  if (response.status === 401) throw new LoginRequiredError();
  if (response.status === 404) throw new NotFoundError();
  if (!response.ok) throw new ServerAwayError(response.status >= 500 ? 'server error' : 'server not reachable');
  try {
    return (await response.json()) as T;
  } catch {
    // For example a captive portal or proxy page instead of the server.
    throw new ServerAwayError('server not reachable');
  }
}

export const api = {
  async login(request: LoginRequest): Promise<SessionInfo> {
    try {
      // The store app gets its session token in the answer (milestone 8).
      const info = await call<SessionInfo & { token?: string }>('/api/login', { method: 'POST', body: JSON.stringify(request) });
      if (IS_APP) setAppToken(info.token ?? null);
      return info;
    } catch (error) {
      if (error instanceof LoginRequiredError) throw new WrongLoginError();
      throw error;
    }
  },
  /** G1: whether the single account still has to be created. */
  setupState: () => call<{ accountExists: boolean }>('/api/setup'),
  async createAccount(request: LoginRequest): Promise<SessionInfo> {
    const response = await apiFetch('/api/setup', {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
    }).catch(() => {
      throw new ServerAwayError('server not reachable');
    });
    if (response.status === 409) throw new AccountExistsError();
    if (!response.ok) throw new ServerAwayError(response.status >= 500 ? 'server error' : 'server not reachable');
    const info = (await response.json()) as SessionInfo & { token?: string };
    if (IS_APP) setAppToken(info.token ?? null);
    return info;
  },
  logout: () => call<{ ok: true }>('/api/logout', { method: 'POST', body: '{}' }),
  deleteAccount: (login: string) => call<{ ok: true }>('/api/account/delete', { method: 'POST', body: JSON.stringify({ login }) }),
  push: (entries: OutboxEntry[]) =>
    call<PushResponse>('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({ entries: entries.map(({ seq: _seq, ...entry }) => entry) }),
    }),
  pull: (after: string) => call<PullResponse>(`/api/sync/pull?after=${encodeURIComponent(after)}`),

  /** C2: how much of a file the server has; null if it does not know the file yet. */
  async uploadState(id: string): Promise<{ received: number; complete: boolean } | null> {
    try {
      return await call<{ received: number; complete: boolean }>(`/api/uploads/${id}`);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  },

  /** Sends one piece of a file at its offset. The answer says how much the server has now. */
  /** E6: the photo of a handwritten answer, in one piece. False while the attempt is not on the server yet. */
  async uploadPhoto(attemptId: string, photo: Blob): Promise<boolean> {
    let response: Response;
    try {
      response = await apiFetch(`/api/attempts/${attemptId}/photo`, {
        method: 'PUT',
        signal: AbortSignal.timeout(120_000),
        headers: { 'content-type': photo.type || 'image/jpeg' },
        body: photo,
      });
    } catch {
      throw new ServerAwayError('server not reachable');
    }
    if (response.status === 401) throw new LoginRequiredError();
    if (response.status === 404) return false;
    if (!response.ok) throw new ServerAwayError(response.status >= 500 ? 'server error' : 'server not reachable');
    return true;
  },

  async uploadChunk(id: string, offset: number, chunk: Blob): Promise<{ received: number; complete: boolean }> {
    let response: Response;
    try {
      response = await apiFetch(`/api/uploads/${id}`, {
        method: 'PUT',
        signal: AbortSignal.timeout(60_000),
        headers: { 'content-type': 'application/octet-stream', 'upload-offset': String(offset) },
        body: chunk,
      });
    } catch {
      throw new ServerAwayError('server not reachable');
    }
    if (response.status === 401) throw new LoginRequiredError();
    // The server has a different amount than expected: continue from there.
    if (response.status === 409) return { received: ((await response.json()) as { received: number }).received, complete: false };
    if (response.status === 404) throw new NotFoundError();
    if (!response.ok) throw new ServerAwayError(response.status >= 500 ? 'server error' : 'server not reachable');
    return (await response.json()) as { received: number; complete: boolean };
  },

  /**
   * The last quick try when the user leaves the app (sync rule 3). It may still be sent after the
   * page has gone; nothing depends on it, because sending a change twice has no effect.
   */
  pushOnLeave(entries: OutboxEntry[]): void {
    const body = JSON.stringify({ entries: entries.map(({ seq: _seq, ...entry }) => entry) });
    if (body.length > 60_000) return;
    apiFetch('/api/sync/push', {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body,
    }).catch(() => {});
  },
};
