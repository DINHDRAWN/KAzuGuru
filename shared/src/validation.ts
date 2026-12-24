import { COURSE_LANGUAGES, type CourseLanguage } from './types.ts';

export const NAME_MAX_LENGTH = 120;

/** The password rule of the account (G1), for the login screen and the command on the mini PC. */
export const MIN_PASSWORD_LENGTH = 8;

/** Trims and collapses inner whitespace, so "  Ethics   2 " becomes "Ethics 2". */
export function normalizeName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/** Returns an error message for the user, or null if the name is fine. */
export function checkName(raw: string, what: 'course' | 'topic' | 'mock exam' | 'set'): string | null {
  const name = normalizeName(raw);
  if (name.length === 0) return `Enter a name for the ${what}.`;
  if (name.length > NAME_MAX_LENGTH) return `Use at most ${NAME_MAX_LENGTH} characters.`;
  return null;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isDateOnly(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isCourseLanguage(value: string): value is CourseLanguage {
  return (COURSE_LANGUAGES as readonly string[]).includes(value);
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}
