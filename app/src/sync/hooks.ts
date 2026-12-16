import { useLiveQuery } from 'dexie-react-hooks';
import { db, getMeta } from '../db/db.ts';
import { SERVER_KEY, SESSION_KEY, type ServerState, type SessionState } from './engine.ts';

/** Screens read the sync state from the local database like everything else (rule 1). */

export function useSession(): SessionState | undefined {
  return useLiveQuery(async () => (await getMeta<SessionState>(SESSION_KEY)) ?? { state: 'none' }, []);
}

export function useServerState(): ServerState | undefined {
  return useLiveQuery(
    async () => (await getMeta<ServerState>(SERVER_KEY)) ?? { status: 'unknown', lastReachedAt: null, outageLogged: false },
    [],
  );
}

/**
 * The user's changes waiting on this device, and when the last of them was made. Activity log
 * entries wait in the outbox too, but they are not the user's work, so they are not counted.
 */
export function useWaiting(): { count: number; lastChangeAt: string | null } | undefined {
  return useLiveQuery(async () => {
    const changes = await db.outbox.where('table').notEqual('activity').sortBy('seq');
    return { count: changes.length, lastChangeAt: changes.at(-1)?.changed_at ?? null };
  }, []);
}
