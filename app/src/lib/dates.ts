import type { Course } from '@kazuguru/shared';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Today on this device as YYYY-MM-DD. */
export function todayLocal(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toUtc(dateOnly: string): Date {
  const [y, m, d] = dateOnly.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

/** Whole days from `today` to `date`; 0 on the day itself, negative once it has passed. */
export function daysBetween(today: string, date: string): number {
  return Math.round((toUtc(date).getTime() - toUtc(today).getTime()) / 86_400_000);
}

/** "2 Feb 2027" */
export function formatDate(dateOnly: string): string {
  const date = toUtc(dateOnly);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2 February 2027", as a date field shows it (screen 45). */
export function formatDateLong(dateOnly: string): string {
  const date = toUtc(dateOnly);
  return `${date.getUTCDate()} ${LONG_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** "Tue, 2 Feb 2027" */
export function formatDateWithWeekday(dateOnly: string): string {
  return `${WEEKDAYS[toUtc(dateOnly).getUTCDay()]}, ${formatDate(dateOnly)}`;
}

export type HomeExam = { course: Course; daysLeft: number } | { course: Course; daysLeft: null };

/**
 * The Exams list on Home: courses with a coming exam, nearest first, then courses without a date.
 * Archived courses and exams that have passed are left out.
 */
export function examsForHome(courses: Course[], today: string): HomeExam[] {
  const active = courses.filter((c) => c.deleted_at === null && !c.archived);
  const dated = active
    .filter((c): c is Course & { exam_date: string } => c.exam_date !== null)
    .map((course) => ({ course, daysLeft: daysBetween(today, course.exam_date) }))
    .filter((e) => e.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.course.name.localeCompare(b.course.name));
  const undated = active.filter((c) => c.exam_date === null).map((course) => ({ course, daysLeft: null }));
  return [...dated, ...undated];
}

/** "13:05" in local time. */
export function formatClock(iso: string, seconds = false): string {
  const d = new Date(iso);
  const parts = [d.getHours(), d.getMinutes(), ...(seconds ? [d.getSeconds()] : [])];
  return parts.map((n) => String(n).padStart(2, '0')).join(':');
}

/** "today, 13:05", "yesterday, 21:40" or "2 Feb 2027, 09:00", in local time. */
export function formatWhen(iso: string, now = new Date()): string {
  const day = todayLocal(new Date(iso));
  const diff = daysBetween(day, todayLocal(now));
  const dayText = diff === 0 ? 'today' : diff === 1 ? 'yesterday' : formatDate(day);
  return `${dayText}, ${formatClock(iso)}`;
}
