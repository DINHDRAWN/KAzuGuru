import { COURSE_COLORS, COURSE_ICONS, COURSE_LANGUAGES, type CourseColor, type CourseIcon, type CourseLanguage } from './types.ts';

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

export function isCourseIcon(value: unknown): value is CourseIcon {
  return (COURSE_ICONS as readonly unknown[]).includes(value);
}

export function isCourseColor(value: unknown): value is CourseColor {
  return (COURSE_COLORS as readonly unknown[]).includes(value);
}

/**
 * C6: the colour of a new course: the first that no other course uses. When all are taken, the
 * first of those used least, so neighbouring courses still differ.
 */
export function nextCourseColor(used: readonly (string | null | undefined)[]): CourseColor {
  const count = (color: CourseColor) => used.filter((u) => u === color).length;
  return COURSE_COLORS.reduce((best, color) => (count(color) < count(best) ? color : best));
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}
