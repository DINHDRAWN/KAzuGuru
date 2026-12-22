import type { Message, Summary } from '@kazuguru/shared';
import { answerDoc, fileName, toFlashcardsCsv, type ExportDoc, type ExportSource, type FlashcardRow } from '../lib/exportDoc.ts';
import { todayLocal } from '../lib/dates.ts';
import { db } from './db.ts';
import { shownSources } from './messages.ts';

/** X1, X2, X4: an answer as an export, from the local database only (X5). */
export async function answerExport(answer: Message, question: Message | undefined): Promise<ExportDoc> {
  const course = await db.courses.get(answer.course_id);
  const files = (await db.materials.bulkGet(answer.material_ids)).filter((m) => m && m.deleted_at === null).map((m) => m!.name);
  const sources = (await shownSources(answer)).map((s) => ({
    number: s.number,
    file: s.material?.name ?? 'A page not on this device yet',
    page: s.pageNumber,
    quote: s.quote,
  }));
  return answerDoc({
    question: question?.text ?? '',
    answer: answer.text,
    course: course?.name ?? '',
    files,
    date: todayLocal(new Date(answer.created_at)),
    sources,
  });
}

/** The sources of an answer or a summary that may be shown (rule 4), for an export. */
async function exportSources(record: { sources: Message['sources'] }): Promise<ExportSource[]> {
  return (await shownSources(record)).map((s) => ({
    number: s.number,
    file: s.material?.name ?? 'A page not on this device yet',
    page: s.pageNumber,
    quote: s.quote,
  }));
}

/**
 * X1, X2, X4: a summary as an export, from the local database only (X5). Entries without a source
 * that may be shown are left out, as on the screen.
 */
export async function summaryExport(summary: Summary): Promise<ExportDoc> {
  const course = await db.courses.get(summary.course_id);
  const files = (await db.materials.bulkGet(summary.material_ids)).filter((m) => m && m.deleted_at === null).map((m) => m!.name);
  const sources = await exportSources(summary);
  const shown = new Set(sources.map((s) => s.number));
  const sections = summary.sections
    .map((section) => ({
      heading: section.heading,
      entries: section.entries
        .map((entry) => ({ term: entry.term, parts: [entry.text, ...entry.sources.filter((n) => shown.has(n))] }))
        .filter((entry) => entry.parts.length > 1),
    }))
    .filter((section) => section.entries.length > 0);
  const used = new Set(sections.flatMap((s) => s.entries.flatMap((e) => e.parts.filter((p) => typeof p === 'number'))));
  return {
    title: summary.title,
    course: course?.name ?? '',
    files,
    date: todayLocal(new Date(summary.created_at)),
    sections,
    sources: sources.filter((s) => used.has(s.number)),
  };
}

/** The terms of a summary with their definitions and shown sources (S7, X3). */
export async function summaryFlashcards(summary: Summary): Promise<FlashcardRow[]> {
  const sources = await exportSources(summary);
  const byNumber = new Map(sources.map((s) => [s.number, s]));
  return summary.sections.flatMap((section) =>
    section.entries.flatMap((entry) => {
      const shown = entry.sources.flatMap((n) => (byNumber.has(n) ? [byNumber.get(n)!] : []));
      return entry.term && shown.length > 0 ? [{ term: entry.term, definition: entry.text, sources: shown }] : [];
    }),
  );
}

/** X3: the flashcard file of a summary. */
export async function summaryCsv(summary: Summary): Promise<{ name: string; content: string }> {
  return { name: fileName(`${summary.title} flashcards`, 'csv'), content: toFlashcardsCsv(await summaryFlashcards(summary)) };
}
