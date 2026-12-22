import type { Message } from '@kazuguru/shared';
import { answerDoc, type ExportDoc } from '../lib/exportDoc.ts';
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
