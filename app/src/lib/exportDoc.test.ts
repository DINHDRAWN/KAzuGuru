import { describe, expect, it } from 'vitest';
import { answerDoc, escapeMarkdown, fileName, longDate, toMarkdown, toPlainText, type ExportDoc } from './exportDoc.ts';

const sources = [
  { number: 1, file: 'Script.pdf', page: 12, quote: 'Two variables are correlated if they vary together.' },
  { number: 3, file: 'Exercise sheet 1.pdf', page: 2, quote: 'Ice cream sales and sunburn both rise in hot weather.' },
];

const answer = answerDoc({
  question: 'Does a correlation prove that one thing causes the other?',
  answer: 'No. A correlation only says that two values change together [1]. A third factor can drive both [2].\n\nAn example: ice cream and sunburn [3].',
  course: 'Example course 1',
  files: ['Script.pdf', 'Exercise sheet 1.pdf'],
  date: '2026-12-22',
  sources,
});

describe('answer export (X1, X2, X4)', () => {
  it('keeps only the sources shown on the screen (rule 4)', () => {
    expect(answer.sections[0]!.entries).toHaveLength(2);
    expect(answer.sections[0]!.entries[0]!.parts).not.toContain(2);
    expect(answer.sources.map((s) => s.number)).toEqual([1, 3]);
  });

  it('copies as plain text with the sources as notes at the end', () => {
    expect(toPlainText(answer)).toBe(
      [
        'Does a correlation prove that one thing causes the other?',
        'Example course 1 · Script.pdf, Exercise sheet 1.pdf · 22 December 2026',
        '',
        'No. A correlation only says that two values change together [1]. A third factor can drive both.',
        '',
        'An example: ice cream and sunburn [3].',
        '',
        'Sources',
        '',
        '[1] Script.pdf, page 12: “Two variables are correlated if they vary together.”',
        '[3] Exercise sheet 1.pdf, page 2: “Ice cream sales and sunburn both rise in hot weather.”',
        '',
      ].join('\n'),
    );
  });

  it('writes Markdown with a numbered source list', () => {
    const md = toMarkdown(answer);
    expect(md).toContain('# Does a correlation prove that one thing causes the other?\n');
    expect(md).toContain('change together \\[1\\]. A third factor can drive both.');
    expect(md).toContain('## Sources\n\n1\\. Script.pdf, page 12: “Two variables are correlated if they vary together.”\n3\\. Exercise sheet 1.pdf, page 2:');
  });
});

describe('AI text stays text (milestone 9 rule)', () => {
  it('escapes Markdown and HTML in AI text', () => {
    expect(escapeMarkdown('<script>alert(1)</script> [link](http://x) **bold** _i_ `code`')).toBe(
      '\\<script\\>alert\\(1\\)\\</script\\> \\[link\\]\\(http://x\\) \\*\\*bold\\*\\* \\_i\\_ \\`code\\`',
    );
    expect(escapeMarkdown('# not a heading')).toBe('\\# not a heading');
    expect(escapeMarkdown('1. not a list')).toBe('1\\. not a list');
    expect(escapeMarkdown('- not a list')).toBe('\\- not a list');
    expect(escapeMarkdown('a &amp; b')).toBe('a \\&amp; b');
  });

  it('writes terms of a summary in bold, the term itself escaped', () => {
    const doc: ExportDoc = {
      title: 'Terms and definitions',
      course: 'Example course 1',
      files: ['Slides 2.pdf'],
      date: '2026-12-22',
      sections: [{ heading: 'Tokenization', entries: [{ term: 'Token*', parts: ['The smallest unit of text.', 1] }] }],
      sources: [{ number: 1, file: 'Slides 2.pdf', page: 4, quote: 'A token is the smallest unit.' }],
    };
    expect(toMarkdown(doc)).toContain('## Tokenization\n\n**Token\\*** – The smallest unit of text. \\[1\\]\n');
    expect(toPlainText(doc)).toContain('Tokenization\n\nToken* – The smallest unit of text. [1]\n');
  });
});

describe('names and dates', () => {
  it('formats the date as on the printed page', () => {
    expect(longDate('2026-12-22')).toBe('22 December 2026');
  });
  it('makes a safe file name from a title', () => {
    expect(fileName('Does a correlation prove: cause/effect?', 'md')).toBe('Does a correlation prove cause effect.md');
    expect(fileName('Übung: Lösungen', 'pdf')).toBe('Übung Lösungen.pdf');
    expect(fileName('???', 'csv')).toBe('KAzuGuru.csv');
  });
});
