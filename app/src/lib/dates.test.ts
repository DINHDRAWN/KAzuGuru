import { describe, expect, it } from 'vitest';
import type { Course } from '@kazuguru/shared';
import { daysBetween, examsForHome, formatDate, formatDateWithWeekday, todayLocal } from './dates.ts';

function course(name: string, exam_date: string | null, extra: Partial<Course> = {}): Course {
  return {
    id: name,
    user_id: null,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    deleted_at: null,
    name,
    language: 'material',
    exam_date,
    archived: false,
    field_times: {},
    ...extra,
  };
}

describe('dates', () => {
  it('counts whole days, 0 on the day itself', () => {
    expect(daysBetween('2026-12-15', '2027-02-02')).toBe(49);
    expect(daysBetween('2026-12-15', '2026-12-15')).toBe(0);
    expect(daysBetween('2026-12-15', '2026-12-14')).toBe(-1);
    // Across the change to summer time
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
  });

  it('formats dates as in the design', () => {
    expect(formatDate('2027-02-02')).toBe('2 Feb 2027');
    expect(formatDateWithWeekday('2027-02-02')).toBe('Tue, 2 Feb 2027');
  });

  it('gives today in local time', () => {
    expect(todayLocal(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05');
  });
});

describe('exams on Home', () => {
  it('lists coming exams nearest first, then courses without a date', () => {
    const list = examsForHome(
      [
        course('No date', null),
        course('Later', '2027-03-01'),
        course('Sooner', '2027-02-02'),
        course('Today', '2026-12-15'),
      ],
      '2026-12-15',
    );
    expect(list.map((e) => [e.course.name, e.daysLeft])).toEqual([
      ['Today', 0],
      ['Sooner', 49],
      ['Later', 76],
      ['No date', null],
    ]);
  });

  it('leaves out past exams, archived and deleted courses', () => {
    const list = examsForHome(
      [
        course('Past', '2026-12-14'),
        course('Archived', '2027-01-10', { archived: true }),
        course('Deleted', '2027-01-10', { deleted_at: '2026-12-10T00:00:00.000Z' }),
        course('Kept', '2027-01-10'),
      ],
      '2026-12-15',
    );
    expect(list.map((e) => e.course.name)).toEqual(['Kept']);
  });
});
