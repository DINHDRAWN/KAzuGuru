import { findQuote, newId, QUESTION_MAX_LENGTH, ValidationError, type Material, type Message, type MessageSource } from '@kazuguru/shared';
import { changeTime, db, getMeta, recordChange, setMeta, stamps, STAMPED_FIELDS } from './db.ts';

/**
 * Ask (A1–A7). A question is written into the local database like every other change; the server
 * answers it, and the answer arrives with the next sync (rule 1).
 */

export interface NewQuestion {
  courseId: string;
  conversationId: string;
  text: string;
  /** The ticked files (A1). */
  materialIds: string[];
  /** "Ask about this page". */
  pageId?: string | null;
}

export async function askQuestion(question: NewQuestion): Promise<string> {
  const text = question.text.trim();
  if (!text) throw new ValidationError('Write a question first.');
  if (text.length > QUESTION_MAX_LENGTH) throw new ValidationError(`A question can have at most ${QUESTION_MAX_LENGTH} characters.`);
  if (question.materialIds.length === 0) throw new ValidationError('Tick at least one file to answer from.');
  const id = newId();
  await db.transaction('rw', db.messages, db.outbox, async () => {
    const { now, stamp } = changeTime();
    const fields = {
      created_at: now,
      course_id: question.courseId,
      conversation_id: question.conversationId,
      role: 'user' as const,
      text,
      material_ids: question.materialIds,
      page_id: question.pageId ?? null,
    };
    await db.messages.add({
      id,
      user_id: null,
      ...fields,
      reply_to: null,
      outcome: null,
      sources: [],
      saved: false,
      updated_at: now,
      deleted_at: null,
      field_times: stamps(Object.keys(fields), stamp),
    });
    await recordChange('messages', id, 'create', fields, now);
  });
  return id;
}

async function changeMessage(id: string, fields: Partial<Pick<Message, 'saved' | 'deleted_at'>>): Promise<void> {
  await db.transaction('rw', db.messages, db.outbox, async () => {
    const message = await db.messages.get(id);
    if (!message) return;
    const { now, stamp } = changeTime();
    const changed = Object.keys(fields).filter((f) => (STAMPED_FIELDS.messages as readonly string[]).includes(f));
    await db.messages.update(id, { ...fields, updated_at: now, field_times: { ...message.field_times, ...stamps(changed, stamp) } });
    await recordChange('messages', id, 'update', fields, now);
  });
}

/** A7: keep an answer under Saved, readable offline, or remove it from there. */
export function setSaved(answerId: string, saved: boolean): Promise<void> {
  return changeMessage(answerId, { saved });
}

/** The questions and answers of a course go with it. */
export async function deleteCourseMessages(courseId: string): Promise<void> {
  const messages = await db.messages.where('course_id').equals(courseId).filter((m) => m.deleted_at === null).toArray();
  for (const message of messages) await changeMessage(message.id, { deleted_at: changeTime().now });
}

/** A conversation, oldest first. */
export async function listConversation(conversationId: string): Promise<Message[]> {
  const messages = await db.messages
    .where('[conversation_id+created_at]')
    .between([conversationId, ''], [conversationId, '￿'])
    .toArray();
  return messages.filter((m) => m.deleted_at === null);
}

export async function getMessage(id: string): Promise<Message | undefined> {
  const message = await db.messages.get(id);
  return message && message.deleted_at === null ? message : undefined;
}

export interface SavedAnswer {
  answer: Message;
  question: Message | undefined;
}

/** A7: the saved answers of a course, newest first. */
export async function listSaved(courseId: string): Promise<SavedAnswer[]> {
  const answers = await db.messages
    .where('course_id')
    .equals(courseId)
    .filter((m) => m.role === 'assistant' && m.saved && m.deleted_at === null)
    .toArray();
  answers.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return Promise.all(answers.map(async (answer) => ({ answer, question: answer.reply_to ? await getMessage(answer.reply_to) : undefined })));
}

/** A source with its page and the place of the quote, ready to show. */
export interface ShownSource extends MessageSource {
  material: Material | undefined;
  pageNumber: number | null;
  /** The quoted passage in the page text; null while the page is not on this device. */
  at: { start: number; end: number } | null;
  pageText: string | null;
}

/**
 * The sources of an answer or a summary as they may be shown. Rule 4: a source whose quote cannot
 * be found on its page is left out. The server has checked every quote already; this checks again
 * here, where the page is shown, in case a page has changed since.
 */
export async function shownSources(answer: { sources: MessageSource[] }): Promise<ShownSource[]> {
  const result: ShownSource[] = [];
  for (const source of answer.sources) {
    const page = await db.pages.get(source.page_id);
    if (page && page.deleted_at === null) {
      const at = findQuote(page.text, source.quote);
      if (!at) continue;
      result.push({ ...source, material: await db.materials.get(page.material_id), pageNumber: page.page_number, at, pageText: page.text });
    } else if (!page) {
      // Not here yet; it arrives with the next sync. The server has checked the quote.
      result.push({ ...source, material: undefined, pageNumber: null, at: null, pageText: null });
    }
  }
  return result;
}

/** The files ticked for the next question in a course, remembered on this device. */
const TICKED_KEY = (courseId: string) => `ask-files:${courseId}`;

export async function getTicked(courseId: string): Promise<string[] | undefined> {
  return getMeta<string[]>(TICKED_KEY(courseId));
}

export async function setTicked(courseId: string, materialIds: string[]): Promise<void> {
  await setMeta(TICKED_KEY(courseId), materialIds);
}
