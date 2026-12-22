import { cleanQuote, findQuote, type MessageSource, type SummarySection } from '@kazuguru/shared';
import type { QuotablePage } from '../ask/check.ts';
import type { SummaryBatchFromAi } from './prompts.ts';

/**
 * Checking and merging the batches of a summary (SPEC, AI design › Summaries, steps 4 and 5).
 * This is plain code, not AI.
 */

/** An entry of one batch whose quote was found on its page. */
export interface CheckedEntry {
  section: string;
  term: string | null;
  text: string;
  source: { page_id: string; quote: string };
}

const MAX_HEADING = 120;
const MAX_TERM = 160;
const MAX_TEXT = 1_000;

function tidy(text: string, max: number): string {
  return text.replace(/\s*\[\d+\]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * S3, A4, rule 4: keeps only entries whose quote is really on the page it names. Source markers in
 * the AI's own text are removed, as they would look like checked sources.
 */
export function checkBatch(batch: SummaryBatchFromAi, pages: Map<string, QuotablePage>, hasTerms: boolean): { entries: CheckedEntry[]; dropped: number } {
  const entries: CheckedEntry[] = [];
  let dropped = 0;
  for (const entry of batch.entries) {
    const page = pages.get(entry.source.page);
    const text = tidy(entry.text, MAX_TEXT);
    if (!page || !findQuote(page.text, entry.source.quote) || text === '') {
      dropped++;
      continue;
    }
    const term = hasTerms ? tidy(entry.term, MAX_TERM) : '';
    entries.push({
      section: tidy(entry.section, MAX_HEADING) || 'Other',
      term: term || null,
      text,
      source: { page_id: page.id, quote: cleanQuote(entry.source.quote) },
    });
  }
  return { entries, dropped };
}

/** "Byte  Pair encoding" and "byte pair Encoding" are the same term (step 5). */
export function sameKey(text: string): string {
  return text.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

export interface SummaryContent {
  sections: SummarySection[];
  sources: MessageSource[];
}

/**
 * S4, step 5: adds a checked batch to what the summary holds. Entries with the same term become one
 * entry that keeps all sources; sections, and the entries in them, follow the order of the first
 * page they come from (`pageOrder`: a page's place in the files, in the course's order). Sources are
 * numbered in the order they appear.
 */
export function mergeSummary(current: SummaryContent, batch: CheckedEntry[], pageOrder: Map<string, number>): SummaryContent {
  type Source = { page_id: string; quote: string };
  type Entry = { term: string | null; text: string; sources: Source[] };
  type Section = { heading: string; entries: Entry[] };

  // Work with the sources themselves; numbers are given again at the end.
  const byNumber = new Map(current.sources.map((s) => [s.number, { page_id: s.page_id, quote: s.quote }]));
  const sections: Section[] = current.sections.map((section) => ({
    heading: section.heading,
    entries: section.entries.map((entry) => ({
      term: entry.term,
      text: entry.text,
      sources: entry.sources.flatMap((n) => (byNumber.has(n) ? [byNumber.get(n)!] : [])),
    })),
  }));

  const addSource = (entry: Entry, source: Source) => {
    if (!entry.sources.some((s) => s.page_id === source.page_id && s.quote === source.quote)) entry.sources.push(source);
  };

  for (const item of batch) {
    const all = sections.flatMap((s) => s.entries);
    const same = item.term
      ? all.find((e) => e.term !== null && sameKey(e.term) === sameKey(item.term!))
      : all.find((e) => e.term === null && sameKey(e.text) === sameKey(item.text));
    if (same) {
      addSource(same, item.source);
      continue;
    }
    let section = sections.find((s) => sameKey(s.heading) === sameKey(item.section));
    if (!section) {
      section = { heading: item.section, entries: [] };
      sections.push(section);
    }
    section.entries.push({ term: item.term, text: item.text, sources: [item.source] });
  }

  // The first page of an entry or a section decides its place; ties keep their order.
  const far = Number.MAX_SAFE_INTEGER;
  const firstPage = (entry: Entry) => Math.min(far, ...entry.sources.map((s) => pageOrder.get(s.page_id) ?? far));
  for (const section of sections) {
    for (const entry of section.entries) entry.sources.sort((a, b) => (pageOrder.get(a.page_id) ?? far) - (pageOrder.get(b.page_id) ?? far));
    section.entries = section.entries.map((e, i) => ({ e, i })).sort((a, b) => firstPage(a.e) - firstPage(b.e) || a.i - b.i).map((x) => x.e);
  }
  const sectionStart = (s: Section) => Math.min(far, ...s.entries.map(firstPage));
  const ordered = sections
    .filter((s) => s.entries.length > 0)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => sectionStart(a.s) - sectionStart(b.s) || a.i - b.i)
    .map((x) => x.s);

  const sources: MessageSource[] = [];
  const numberOf = new Map<string, number>();
  const result: SummarySection[] = ordered.map((section) => ({
    heading: section.heading,
    entries: section.entries.map((entry) => ({
      term: entry.term,
      text: entry.text,
      sources: entry.sources.map((source) => {
        const key = `${source.page_id}\n${source.quote}`;
        let number = numberOf.get(key);
        if (number === undefined) {
          number = sources.length + 1;
          numberOf.set(key, number);
          sources.push({ number, page_id: source.page_id, quote: source.quote });
        }
        return number;
      }),
    })),
  }));
  return { sections: result, sources };
}
