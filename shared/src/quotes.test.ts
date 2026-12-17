import { describe, expect, it } from 'vitest';
import { cleanQuote, findQuote } from './quotes.ts';

const page = [
  '2.3 Correlation',
  '',
  'Two variables are corre-',
  'lated if they vary   together. The coefficient',
  'lies between −1 and 1. This is a data-',
  'driven “rule of thumb”, see the ﬁgure.',
].join('\n');

function quoted(quote: string): string | null {
  const at = findQuote(page, quote);
  return at ? page.slice(at.start, at.end) : null;
}

describe('A4: a quote counts only if it is on its page', () => {
  it('finds a passage across line breaks, split words and extra spaces', () => {
    expect(quoted('Two variables are correlated if they vary together.')).toBe(
      'Two variables are corre-\nlated if they vary   together.',
    );
  });

  it('ignores typographic quotes, dashes and ligatures, and quotation marks around the quote', () => {
    expect(quoted('"data-driven "rule of thumb", see the figure."')).toBe('data-\ndriven “rule of thumb”, see the ﬁgure.');
    expect(quoted('lies between -1 and 1.')).toBe('lies between −1 and 1.');
    expect(quoted('… vary together. The coefficient …')).toBe('vary   together. The coefficient');
  });

  it('rejects changed words, case, numbers and passages that are not there', () => {
    expect(findQuote(page, 'Two variables are correlated if they move together.')).toBeNull();
    expect(findQuote(page, 'two variables are correlated if they vary together.')).toBeNull();
    expect(findQuote(page, 'lies between -2 and 1.')).toBeNull();
    expect(findQuote(page, 'Correlation does not imply causation.')).toBeNull();
  });

  it('rejects quotes too short to prove anything', () => {
    expect(findQuote(page, 'together')).toBeNull();
    expect(findQuote(page, '"..."')).toBeNull();
  });

  it('cleans a quote for comparison', () => {
    expect(cleanQuote('  “Two  variables\nare” ')).toBe('Two variables are');
  });
});
