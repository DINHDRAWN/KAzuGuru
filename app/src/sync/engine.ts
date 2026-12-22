import { liveQuery } from 'dexie';
import { apiFetch, IS_APP, setAppToken } from '../lib/client.ts';
import { mergeRecords, PUSH_LIMIT, type PulledRecord, type SessionInfo, type SyncedRecord } from '@kazuguru/shared';
import { logDeviceEvent, purgeOldActivity } from '../db/activity.ts';
import { db, deviceId, getMeta, setMeta } from '../db/db.ts';
import { deviceType } from '../lib/device.ts';
import { api, LoginRequiredError, ServerAwayError } from './api.ts';
import { uploadPending } from './uploader.ts';

/** Who is logged in on this device. "expired": the server asked for a new login (G3). */
export interface SessionState {
  state: 'none' | 'active' | 'expired';
  accountId?: string;
  login?: string;
  deviceName?: string;
}

/** How the server was doing at the last try. Shown on Home, Sync and Settings. */
export interface ServerState {
  status: 'unknown' | 'connected' | 'away';
  lastReachedAt: string | null;
  /** One "sync failed" entry per outage, not one per retry. */
  outageLogged: boolean;
}

export const SESSION_KEY = 'session';
export const SERVER_KEY = 'server';
const CURSOR_KEY = 'cursor';

const FIRST_RETRY_MS = 5_000;
const MAX_RETRY_MS = 60_000;

async function serverState(): Promise<ServerState> {
  return (await getMeta<ServerState>(SERVER_KEY)) ?? { status: 'unknown', lastReachedAt: null, outageLogged: false };
}

/** Puts fetched records into the local database; for each field the newer value wins (rule 5). */
export async function applyPulled(records: PulledRecord[]): Promise<void> {
  await db.transaction('rw', [db.courses, db.topics, db.activity, db.materials, db.pages, db.ai_budgets, db.messages, db.exercise_sets, db.exercises, db.attempts, db.exams, db.exam_runs, db.summaries], async () => {
    for (const { table, record } of records) {
      const incoming = record as unknown as SyncedRecord;
      const store = db.table<SyncedRecord, string>(table);
      const local = await store.get(incoming.id);
      if (!local) {
        await store.put(incoming);
        continue;
      }
      const merged = mergeRecords(local, incoming);
      // Set by the server only.
      const serverFields: Record<string, unknown> = { user_id: incoming.user_id };
      if (table === 'activity') {
        for (const f of ['device_id', 'device_name', 'is_problem']) serverFields[f] = record[f];
      }
      const next = { ...merged.record, ...serverFields } as SyncedRecord;
      if (incoming.updated_at > next.updated_at) next.updated_at = incoming.updated_at;
      await store.put(next);
    }
  });
}

/**
 * Keeps this device and the server in step (SPEC, Sync rules). There is no sync button: changes
 * are sent at once, changes from other devices arrive while the app is open, and while the server
 * is away everything waits on the device and is retried by itself.
 */
export class SyncEngine {
  private running = false;
  private again = false;
  private started = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryDelay = FIRST_RETRY_MS;
  private events: { close: () => void } | null = null;
  private eventsPausedUntil = 0;
  private uploading: Promise<void> | null = null;
  private uploadAgain = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    let lastCount = Number.POSITIVE_INFINITY;
    // Every new outbox entry is sent at once (rule 3).
    liveQuery(() => db.outbox.count()).subscribe((count) => {
      if (count > lastCount) void this.nudge();
      lastCount = count;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.sync();
      else void this.leave();
    });
    window.addEventListener('online', () => void this.sync());
    window.addEventListener('pagehide', () => void this.leave());
    void this.sync();
  }

  /** After a local change. While the server is away the retry timer takes care of it. */
  private async nudge(): Promise<void> {
    if ((await serverState()).status === 'away') return;
    await this.sync();
  }

  /** "Try again" on the Sync screen. */
  async retryNow(): Promise<ServerState> {
    this.retryDelay = FIRST_RETRY_MS;
    await this.sync();
    return serverState();
  }

  async sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return;
    }
    const session = await getMeta<SessionState>(SESSION_KEY);
    if (session?.state !== 'active') {
      this.closeEvents();
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        await this.pushAll();
        await this.pullAll();
      } while (this.again);
      await this.reached();
      this.openEvents();
      this.startUploads();
    } catch (error) {
      if (error instanceof LoginRequiredError) await this.sessionEnded();
      else if (error instanceof ServerAwayError) await this.away(error.message);
      else throw error;
    } finally {
      this.running = false;
    }
  }

  /**
   * Files go up beside the normal sync, so a large upload does not hold back other changes.
   * When a file is complete, the next sync brings the server's progress.
   */
  private startUploads(): void {
    if (this.uploading) {
      this.uploadAgain = true;
      return;
    }
    this.uploading = (async () => {
      let sent = false;
      do {
        this.uploadAgain = false;
        if ((await db.uploads.count()) === 0 && (await db.photos.filter((p) => !p.sent).count()) === 0) break;
        if (await uploadPending()) sent = true;
      } while (this.uploadAgain);
      return sent;
    })()
      .then(
        // Only after a file went up: fetch the server's progress for it.
        (sent) => (sent ? this.sync() : undefined),
        async (error) => {
          if (error instanceof LoginRequiredError) await this.sessionEnded();
          else if (error instanceof ServerAwayError) await this.away(error.message);
          else console.warn('Upload failed', error);
        },
      )
      .finally(() => {
        this.uploading = null;
      });
  }

  private async pushAll(): Promise<void> {
    for (;;) {
      const batch = await db.outbox.orderBy('seq').limit(PUSH_LIMIT).toArray();
      if (batch.length === 0) return;
      const result = await api.push(batch);
      // An entry leaves the outbox only after the server confirmed it (rule 6). Refused entries
      // leave too, so that one bad change cannot block all others.
      const done = new Set([...result.confirmed, ...result.rejected.map((r) => r.change_id)]);
      if (result.rejected.length) console.warn('The server refused changes', result.rejected);
      await db.outbox.bulkDelete(batch.filter((e) => done.has(e.change_id)).map((e) => e.seq!));
      if (batch.length < PUSH_LIMIT || done.size === 0) return;
    }
  }

  private async pullAll(): Promise<void> {
    let cursor = (await getMeta<string>(CURSOR_KEY)) ?? '0';
    for (;;) {
      const page = await api.pull(cursor);
      await applyPulled(page.records);
      cursor = page.cursor;
      await setMeta(CURSOR_KEY, cursor);
      if (!page.more) break;
    }
    await purgeOldActivity();
  }

  private async reached(): Promise<void> {
    clearTimeout(this.retryTimer);
    this.retryDelay = FIRST_RETRY_MS;
    await setMeta(SERVER_KEY, { status: 'connected', lastReachedAt: new Date().toISOString(), outageLogged: false });
  }

  private async away(reason: string): Promise<void> {
    this.closeEvents();
    const state = await serverState();
    await setMeta(SERVER_KEY, { ...state, status: 'away', outageLogged: true });
    // L2, L3: the failed sync is logged once per outage and sent with the next sync.
    if (!state.outageLogged) await logDeviceEvent('sync failed', reason);
    clearTimeout(this.retryTimer);
    if (document.visibilityState === 'visible') {
      this.retryTimer = setTimeout(() => void this.sync(), this.retryDelay);
      this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_MS);
    }
  }

  /** G3: the server wants a new login. The app stays usable until then; waiting changes are kept. */
  private async sessionEnded(): Promise<void> {
    this.closeEvents();
    clearTimeout(this.retryTimer);
    const session = await getMeta<SessionState>(SESSION_KEY);
    await setMeta(SESSION_KEY, { ...session, state: 'expired' });
    const state = await serverState();
    await setMeta(SERVER_KEY, { ...state, status: 'connected', lastReachedAt: new Date().toISOString(), outageLogged: false });
  }

  /** The last quick try when the user leaves the app; nothing depends on it (rule 3). */
  private async leave(): Promise<void> {
    this.closeEvents();
    const session = await getMeta<SessionState>(SESSION_KEY);
    if (session?.state !== 'active') return;
    const entries = await db.outbox.orderBy('seq').limit(100).toArray();
    if (entries.length) api.pushOnLeave(entries);
  }

  private openEvents(): void {
    if (this.events || document.visibilityState !== 'visible') return;
    if (Date.now() < this.eventsPausedUntil) return;
    const failed = () => {
      // The next sync finds out whether the server is away; avoid reconnecting in a tight loop.
      this.closeEvents();
      this.eventsPausedUntil = Date.now() + 10_000;
      void this.sync();
    };
    if (IS_APP) {
      // The store app cannot send its token with EventSource, so it reads the stream itself.
      this.events = readEvents(() => void this.sync(), failed);
      return;
    }
    if (typeof EventSource === 'undefined') return;
    const events = new EventSource('/api/events');
    events.addEventListener('change', () => void this.sync());
    events.onerror = failed;
    this.events = events;
  }

  private closeEvents(): void {
    this.events?.close();
    this.events = null;
  }

  /** G1 */
  async login(login: string, password: string): Promise<void> {
    await this.startSession(await api.login({ login, password, device: { id: deviceId(), kind: deviceType() } }));
  }

  /** G1: creates the single account, while none exists, and logs this device in. */
  async createAccount(login: string, password: string): Promise<void> {
    await this.startSession(await api.createAccount({ login, password, device: { id: deviceId(), kind: deviceType() } }));
  }

  private async startSession(info: SessionInfo): Promise<void> {
    await setMeta(SESSION_KEY, {
      state: 'active',
      accountId: info.account.id,
      login: info.account.login,
      deviceName: info.device.name,
    } satisfies SessionState);
    await setMeta(SERVER_KEY, { status: 'connected', lastReachedAt: new Date().toISOString(), outageLogged: false });
    void this.sync();
  }

  /** G5: log out and remove the app's data from this device. Warn first if changes are waiting. */
  async logout(): Promise<void> {
    this.stop();
    try {
      await api.logout();
    } catch {
      // Offline: the data is removed from the device anyway.
    }
    await this.wipe();
  }

  /** SPEC, Privacy: delete the account and its data on the server, then on this device. */
  async deleteAccount(login: string): Promise<void> {
    await api.deleteAccount(login);
    this.stop();
    await this.wipe();
  }

  private stop(): void {
    this.closeEvents();
    clearTimeout(this.retryTimer);
  }

  private async wipe(): Promise<void> {
    setAppToken(null);
    await db.delete();
    window.location.replace('/');
  }
}

/** Server events for the store app: the same stream as EventSource, read with its token. */
function readEvents(onChange: () => void, onError: () => void): { close: () => void } {
  const controller = new AbortController();
  let closed = false;
  void (async () => {
    try {
      const response = await apiFetch('/api/events', { signal: controller.signal });
      if (!response.ok || !response.body) throw new Error(`events ${response.status}`);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          if (/^event: change$/m.test(buffer.slice(0, end))) onChange();
          buffer = buffer.slice(end + 2);
        }
      }
      throw new Error('events ended');
    } catch {
      if (!closed) onError();
    }
  })();
  return {
    close: () => {
      closed = true;
      controller.abort();
    },
  };
}

export const sync = new SyncEngine();
