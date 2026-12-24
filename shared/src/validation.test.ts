import { describe, expect, it } from 'vitest';
import { checkName, isCourseColor, isCourseIcon, isCourseLanguage, isDateOnly, NAME_MAX_LENGTH, nextCourseColor, normalizeName } from './validation.ts';
import { COURSE_COLORS } from './types.ts';

describe('names', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeName('  Ethics   in\tCS \n')).toBe('Ethics in CS');
  });

  it('rejects empty names and accepts normal ones', () => {
    expect(checkName('   ', 'course')).toBe('Enter a name for the course.');
    expect(checkName('', 'topic')).toBe('Enter a name for the topic.');
    expect(checkName('Introduction to LLMs', 'course')).toBeNull();
  });

  it('limits the length', () => {
    expect(checkName('x'.repeat(NAME_MAX_LENGTH), 'topic')).toBeNull();
    expect(checkName('x'.repeat(NAME_MAX_LENGTH + 1), 'topic')).not.toBeNull();
  });
});

describe('dates and languages', () => {
  it('accepts only real calendar dates', () => {
    expect(isDateOnly('2027-02-02')).toBe(true);
    expect(isDateOnly('2028-02-29')).toBe(true);
    expect(isDateOnly('2027-02-29')).toBe(false);
    expect(isDateOnly('2027-2-2')).toBe(false);
    expect(isDateOnly('02.02.2027')).toBe(false);
  });

  it('knows the course languages', () => {
    expect(isCourseLanguage('material')).toBe(true);
    expect(isCourseLanguage('de')).toBe(true);
    expect(isCourseLanguage('fr')).toBe(false);
  });
});

describe('C6 course icons and colours', () => {
  it('knows the 10 icons and 7 colours, and red is never a course colour (V3)', () => {
    expect(isCourseIcon('network')).toBe(true);
    expect(isCourseIcon('rocket')).toBe(false);
    expect(isCourseColor('teal')).toBe(true);
    expect(isCourseColor('red')).toBe(false);
    expect(COURSE_COLORS).toHaveLength(7);
  });

  it('gives a new course the first colour no other course uses, else the first of the least used', () => {
    expect(nextCourseColor([])).toBe('blue');
    expect(nextCourseColor(['blue', 'teal', null, undefined])).toBe('green');
    expect(nextCourseColor(['teal'])).toBe('blue');
    expect(nextCourseColor([...COURSE_COLORS])).toBe('blue');
    expect(nextCourseColor([...COURSE_COLORS, 'blue', 'teal'])).toBe('green');
  });
});
