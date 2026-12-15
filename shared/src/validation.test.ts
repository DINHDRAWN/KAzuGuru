import { describe, expect, it } from 'vitest';
import { checkName, isCourseLanguage, isDateOnly, NAME_MAX_LENGTH, normalizeName } from './validation.ts';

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
