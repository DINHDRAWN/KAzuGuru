import type { TestPage } from './pdf.ts';

/**
 * A slide deck: each page has a heading, one definition and notes, about 3,000 characters, so a
 * batch of about 24,000 characters holds 8 pages. `marker` goes on every page (see server/src/ai/fake.ts).
 */
export function deckPages(count: number, marker = ''): TestPage[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const chapter = n <= 10 ? 'Tokenization' : n <= 20 ? 'Model input' : 'Attention';
    const notes = Array.from({ length: 38 }, (_, l) => `Notes on this slide follow here for the lecture, line ${l + 1} of the notes.`);
    return { lines: [chapter, `Term ${n} is the idea explained on slide ${n} of this deck. ${marker}`.trim(), ...notes] };
  });
}
