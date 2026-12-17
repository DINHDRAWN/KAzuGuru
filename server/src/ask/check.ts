import { cleanQuote, findQuote, type MessageOutcome, type MessageSource } from '@kazuguru/shared';
import type { AnswerFromAi } from './prompts.ts';

/** A page an answer may quote, by the ref it had in the request. */
export interface QuotablePage {
  id: string;
  text: string;
}

export interface CheckedAnswer {
  outcome: MessageOutcome;
  text: string;
  sources: MessageSource[];
  /** Sources dropped because their quote is not on their page; for tests and the server log. */
  dropped: number;
}

const MISSING_CHARS = 120;

/**
 * A4, rule 4: keeps only sources whose quote is really on its page, and only statements that keep
 * at least one source. Sources are numbered in the order they first appear. If nothing is left,
 * the files do not answer the question (A5).
 */
export function checkAnswer(answer: AnswerFromAi, pages: Map<string, QuotablePage>): CheckedAnswer {
  const sources: MessageSource[] = [];
  const numberOf = new Map<string, number>();
  const statements: string[] = [];
  let dropped = 0;

  for (const statement of answer.statements) {
    const numbers: number[] = [];
    for (const source of statement.sources) {
      const page = pages.get(source.page);
      if (!page || !findQuote(page.text, source.quote)) {
        dropped++;
        continue;
      }
      const quote = cleanQuote(source.quote);
      const key = `${page.id}\n${quote}`;
      let number = numberOf.get(key);
      if (number === undefined) {
        number = sources.length + 1;
        numberOf.set(key, number);
        sources.push({ number, page_id: page.id, quote });
      }
      if (!numbers.includes(number)) numbers.push(number);
    }
    // Source markers in the AI's own text would look like checked sources; they are removed.
    const text = statement.text.replace(/\s*\[\d+\]/g, '').replace(/\s+/g, ' ').trim();
    if (numbers.length === 0 || text === '') continue;
    statements.push(withMarkers(text, numbers));
  }

  if (statements.length === 0) {
    const missing = answer.answerable ? '' : answer.missing.replace(/\s+/g, ' ').trim().slice(0, MISSING_CHARS);
    return { outcome: 'not_answered', text: missing, sources: [], dropped };
  }
  return { outcome: 'answered', text: statements.join(' '), sources, dropped };
}

/** "They change together." with sources 1 and 2 becomes "They change together [1][2]." */
function withMarkers(text: string, numbers: number[]): string {
  const markers = numbers.map((n) => `[${n}]`).join('');
  const end = /[.!?:;]+$/.exec(text);
  return end ? `${text.slice(0, end.index)} ${markers}${end[0]}` : `${text} ${markers}`;
}
