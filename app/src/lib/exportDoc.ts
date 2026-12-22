/**
 * X1–X5: what an export holds, made on the device from the local database, so it works offline
 * and sends nothing to the server. AI text is only ever written as text: escaped in Markdown, and
 * as text nodes in the printed page.
 */

/** A piece of an entry: text, or the number of a source after it. */
export type Part = string | number;

export type ExportEntry = { term: string | null; parts: Part[] };
export type ExportSection = { heading: string | null; entries: ExportEntry[] };
export type ExportSource = { number: number; file: string; page: number | null; quote: string };

export type ExportDoc = {
  title: string;
  course: string;
  files: string[];
  /** YYYY-MM-DD */
  date: string;
  sections: ExportSection[];
  sources: ExportSource[];
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "22 December 2026" */
export function longDate(dateOnly: string): string {
  const [y, m, d] = dateOnly.split('-').map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "Example course 1 · Slides 2.pdf · 22 December 2026" */
export function metaLine(doc: ExportDoc): string {
  return [doc.course, doc.files.join(', '), longDate(doc.date)].filter(Boolean).join(' · ');
}

/** The parts of an answer's text: plain text and source numbers ("… together [1]."). */
export function textParts(text: string): Part[] {
  return text.split(/(\[\d+\])/).flatMap((part): Part[] => {
    const marker = /^\[(\d+)\]$/.exec(part);
    if (marker) return [Number(marker[1])];
    return part ? [part] : [];
  });
}

/** Leaves out numbers without a shown source, and the space before them ("both [2]." → "both."). */
function withoutHidden(parts: Part[], shown: Set<number>): Part[] {
  const out: Part[] = [];
  for (const part of parts) {
    if (typeof part === 'number' && !shown.has(part)) {
      const last = out.at(-1);
      if (typeof last === 'string') out[out.length - 1] = last.replace(/\s+$/, '');
      continue;
    }
    const last = out.at(-1);
    if (typeof part === 'string' && typeof last === 'string') out[out.length - 1] = last + part;
    else out.push(part);
  }
  return out;
}

/**
 * An answer as an export: one entry per paragraph. Only the sources shown on the screen are kept
 * (rule 4), and a number without a shown source is left out, as on the screen.
 */
export function answerDoc(input: {
  question: string;
  answer: string;
  course: string;
  files: string[];
  date: string;
  sources: ExportSource[];
}): ExportDoc {
  const shown = new Set(input.sources.map((s) => s.number));
  const entries = input.answer
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => ({ term: null, parts: withoutHidden(textParts(paragraph), shown) }));
  return {
    title: input.question.trim() || 'Answer',
    course: input.course,
    files: input.files,
    date: input.date,
    sections: [{ heading: null, entries }],
    sources: input.sources,
  };
}

/** "Slides 2.pdf, page 4" */
export function sourcePlace(source: ExportSource): string {
  return source.page === null ? source.file : `${source.file}, page ${source.page}`;
}

/** Text of an entry with its source numbers as " [1]" (plain text) or "[1]" after the text. */
function plainEntry(entry: ExportEntry, number: (n: number) => string, text: (t: string) => string): string {
  let out = '';
  for (const part of entry.parts) {
    if (typeof part === 'number') out = `${out.replace(/\s+$/, '')}${number(part)}`;
    else out += text(part);
  }
  out = out.trim();
  return entry.term ? `${text(entry.term)} – ${out}` : out;
}

/** X4: plain text, with the sources as numbered notes at the end. */
export function toPlainText(doc: ExportDoc): string {
  const lines = [doc.title, metaLine(doc), ''];
  for (const section of doc.sections) {
    if (section.heading) lines.push(section.heading, '');
    for (const entry of section.entries) lines.push(plainEntry(entry, (n) => ` [${n}]`, (t) => t), '');
  }
  if (doc.sources.length > 0) {
    lines.push('Sources', '');
    for (const source of doc.sources) lines.push(`[${source.number}] ${sourcePlace(source)}: “${source.quote}”`);
  }
  return `${lines.join('\n').trim()}\n`;
}

/**
 * AI text as literal Markdown text: every character that Markdown or HTML could read as markup is
 * escaped, so a "<script>" or "[link](…)" in an answer stays text in Notion, Obsidian or OneNote.
 */
export function escapeMarkdown(text: string): string {
  return text
    .replace(/[\\`*_{}[\]()<>#+!|~&$]/g, (c) => `\\${c}`)
    .replace(/\r?\n/g, ' ')
    .replace(/^(\s*)(\d+)\.(\s)/, '$1$2\\.$3')
    .replace(/^(\s*)-(\s)/, '$1\\-$2')
    .replace(/^(\s*)=/, '$1\\=');
}

/** X2: Markdown, with the sources as a numbered list at the end. */
export function toMarkdown(doc: ExportDoc): string {
  const lines = [`# ${escapeMarkdown(doc.title)}`, '', `*${escapeMarkdown(metaLine(doc))}*`, ''];
  for (const section of doc.sections) {
    if (section.heading) lines.push(`## ${escapeMarkdown(section.heading)}`, '');
    for (const entry of section.entries) {
      const body = plainEntry(
        { term: null, parts: entry.parts },
        (n) => ` \\[${n}\\]`,
        escapeMarkdown,
      );
      lines.push(entry.term ? `**${escapeMarkdown(entry.term)}** – ${body}` : body, '');
    }
  }
  if (doc.sources.length > 0) {
    lines.push('## Sources', '');
    for (const source of doc.sources) {
      lines.push(`${source.number}\\. ${escapeMarkdown(sourcePlace(source))}: “${escapeMarkdown(source.quote)}”`);
    }
  }
  return `${lines.join('\n').trim()}\n`;
}

/** A file name from a title: letters, digits and spaces, at most 60 characters. */
export function fileName(title: string, extension: string): string {
  const base = title
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return `${base || 'KAzuGuru'}.${extension}`;
}

/** One flashcard of a summary: its term, its definition and where it is from. */
export interface FlashcardRow {
  term: string;
  definition: string;
  sources: ExportSource[];
}

/**
 * A CSV field: always quoted, quotes doubled, and a field that starts with =, +, - or @ gets a
 * leading ', so a spreadsheet does not run it as a formula.
 */
export function csvField(text: string): string {
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * X3: the terms of a summary as a CSV file for Anki or Quizlet: term, definition, and the source
 * as "file, page". No header row, so every row becomes a card.
 */
export function toFlashcardsCsv(rows: FlashcardRow[]): string {
  return rows
    .map((row) => [row.term, row.definition, row.sources.map(sourcePlace).join('; ')].map(csvField).join(','))
    .join('\r\n')
    .concat(rows.length > 0 ? '\r\n' : '');
}
