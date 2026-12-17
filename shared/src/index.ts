export * from './types.ts';
export * from './validation.ts';
export * from './sync.ts';
export * from './quotes.ts';
export * from './grading.ts';
export * from './exams.ts';
export * from './repetition.ts';
export type { LoginRequest, PushRequest } from './schemas.ts';

/** A new record id, created on the device (sync rule 1). */
export function newId(): string {
  return crypto.randomUUID();
}

let lastTime = 0;

/**
 * The current time as stored in records. Never returns the same or an earlier time twice in a
 * row, so changes made on one device keep their order even within one millisecond.
 */
export function nowIso(): string {
  lastTime = Math.max(Date.now(), lastTime + 1);
  return new Date(lastTime).toISOString();
}
