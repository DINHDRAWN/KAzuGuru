import type { z } from 'zod';
import { estimateInputTokens } from './prices.ts';
import type { AiModelRole, AiProvider, AiRequest, AiUsage } from './provider.ts';

/**
 * For tests only (AI_PROVIDER=fake): answers without the network and without a key, at fixed
 * fake prices, so the monthly limit can be tested. It never contains course material of its own.
 *
 * - Reading a page image returns a fixed sentence.
 * - Matching pages: a page covers each allowed topic whose name appears in its text.
 * - Search terms: the longer words of the question. A question asking for terms and definitions,
 *   a summary or a cheat sheet wants a summary (S1).
 * - Summaries: each sentence "X is …" on a page becomes the term X with that sentence as its text
 *   and quote, in a section named after the page's first line. A page with "FAILBATCH" makes the
 *   batch fail; "INVENT" adds an entry whose quote is on no page; "SLOWBATCH" makes each batch take
 *   1.5 seconds, so a test can press Stop while it is written.
 * - Answers: the sentence of the given pages that shares the most longer words with the question,
 *   quoted as its source; with fewer than two shared words the pages do not answer it. A question
 *   containing "INVENT" also gets a statement with an invented quote, which the check must remove.
 * - Exercises: made from sentences of the given pages. Every fourth multiple choice exercise has a
 *   wrong solution, which the second call must catch. The check solves them from the pages.
 * - Grading: full points for a criterion if the answer shares two longer words with the model
 *   answer. An answer containing "UNREADABLE" cannot be read.
 */
export class FakeProvider implements AiProvider {
  calls = 0;
  /** Every request, so tests can see what the AI was given. */
  readonly requests: AiRequest[] = [];
  private choiceWritten = 0;
  private sentenceAt = 0;

  /** Writes the exercises asked for in <slots>, from sentences of the given pages. */
  private fakeWrite(text: string) {
    const slots = JSON.parse(/<slots>([\s\S]*?)<\/slots>/.exec(text)?.[1] ?? '[]') as { type: string; points?: number; topic_id?: string | null }[];
    const topics = JSON.parse(/<topics>([\s\S]*?)<\/topics>/.exec(text)?.[1] ?? '[]') as { id: string }[];
    const sentences = pageSentences(text).filter((s) => s.sentence.split(' ').length >= 5);
    const exercises = slots.map((slot) => {
      const { ref, sentence } = sentences[this.sentenceAt++ % Math.max(1, sentences.length)] ?? { ref: 'P1', sentence: 'No text.' };
      const type = slot.type === 'any' ? 'open_text' : slot.type;
      // A mock exam's slot gives the points; the rubric adds up to them.
      const points = slot.points;
      const base = {
        type,
        topic_id: slot.topic_id !== undefined ? slot.topic_id : (topics[0]?.id ?? null),
        options: null,
        correct_option: null,
        value: null,
        tolerance: null,
        unit: null,
        model_answer: null,
        language: null,
        explanation: `The material says: ${sentence}`,
        source_pages: [ref],
      };
      if (type === 'multiple_choice') {
        // Every fourth one is wrong on purpose.
        const wrong = ++this.choiceWritten % 4 === 0;
        return {
          ...base,
          title: 'Which statement is in the material?',
          task: 'Choose the statement that the material makes.',
          options: [sentence, 'The material says nothing like this, A.', 'The material says nothing like this, B.', 'The material says nothing like this, C.'],
          correct_option: wrong ? 1 : 0,
          rubric: [{ points: points ?? 1, criterion: 'Correct answer' }],
        };
      }
      if (type === 'numeric') {
        return {
          ...base,
          title: 'Count the words',
          task: `How many words does this sentence have: "${sentence}"`,
          value: sentence.split(' ').length,
          tolerance: 0,
          unit: 'words',
          rubric: [{ points: points ?? 1, criterion: 'Correct number' }],
        };
      }
      if (type === 'code') {
        const words = sentence.split(' ').slice(0, 4).join(' ').replace(/"/g, '');
        return {
          ...base,
          title: 'Write a function',
          task: `Write a Python function text() that returns "${words}".`,
          model_answer: `def text():\n    return "${words}"`,
          language: 'Python',
          rubric: [{ points: points ?? 2, criterion: 'Returns the right text' }],
        };
      }
      return {
        ...base,
        title: 'Explain a passage',
        task: `Explain in your own words: "${sentence}"`,
        model_answer: sentence,
        rubric:
          points === undefined || points >= 2
            ? [
                { points: points === undefined ? 1 : Math.ceil(points / 2), criterion: 'Names the main idea' },
                { points: points === undefined ? 1 : Math.floor(points / 2), criterion: 'Uses the terms of the material' },
              ]
            : [{ points, criterion: 'Names the main idea' }],
      };
    });
    return { exercises };
  }

  modelId(_role: AiModelRole): string {
    return 'fake';
  }

  private usage(request: AiRequest): AiUsage {
    return { inputTokens: estimateInputTokens(request), outputTokens: 200, cacheWriteTokens: 0, cacheReadTokens: 0 };
  }

  async generateText(request: AiRequest): Promise<{ text: string; usage: AiUsage }> {
    this.calls++;
    this.requests.push(request);
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { text: 'Text read by the AI from the page image.', usage: this.usage(request) };
  }

  async generateStructured<T>(request: AiRequest, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }> {
    this.calls++;
    this.requests.push(request);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const text = request.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n');
    if (text.includes('<summary_batch>')) {
      if (text.includes('SLOWBATCH')) await new Promise((resolve) => setTimeout(resolve, 1_500));
      return { data: schema.parse(fakeSummaryBatch(text)), usage: this.usage(request) };
    }
    if (text.includes('<plan_exam>')) return { data: schema.parse(fakePlan(text)), usage: this.usage(request) };
    if (text.includes('<write_exercises>')) return { data: schema.parse(this.fakeWrite(text)), usage: this.usage(request) };
    if (text.includes('<exercises_to_check>')) return { data: schema.parse(fakeCheck(text)), usage: this.usage(request) };
    if (text.includes('<student_answer>')) {
      return { data: schema.parse(fakeGrade(text, request.content.some((c) => c.type === 'image'))), usage: this.usage(request) };
    }
    if (text.includes('<sample>')) return { data: schema.parse(fakeSearch(text)), usage: this.usage(request) };
    if (text.includes('<pages>')) return { data: schema.parse(fakeAnswer(text)), usage: this.usage(request) };
    const topics = JSON.parse(/<topics>([\s\S]*?)<\/topics>/.exec(text)?.[1] ?? '[]') as { id: string; name: string }[];
    const pages = [...text.matchAll(/<page number="(\d+)">([\s\S]*?)<\/page>/g)].map(([, number, body]) => ({
      page_number: Number(number),
      topic_ids: topics.filter((t) => body!.toLowerCase().includes(t.name.toLowerCase())).map((t) => t.id),
    }));
    return { data: schema.parse({ pages }), usage: this.usage(request) };
  }
}

/** Longer words of a text, in lower case: what the fake AI understands of it. */
function words(text: string): string[] {
  return [...new Set(text.toLowerCase().match(/\p{L}{5,}/gu) ?? [])];
}

function questionOf(text: string): string {
  return /<question>([\s\S]*?)<\/question>/.exec(text)?.[1] ?? '';
}

function fakeSearch(text: string) {
  const question = questionOf(text);
  const summary = /terms and definitions|summar|cheat sheet|zusammenfass|begriffe/i.test(question);
  const terms = /terms|begriffe/i.test(question);
  return {
    kind: summary ? 'summary' : 'answer',
    title: summary ? (terms ? 'Terms and definitions' : 'Summary') : '',
    entry: summary ? (terms ? 'a term and its definition' : 'a key point') : '',
    has_terms: summary && terms,
    search_terms: words(question).slice(0, 12),
    topic_ids: [],
  };
}

/** S3: "X is …" sentences become terms; the first line of a page names its section. */
function fakeSummaryBatch(text: string) {
  if (text.includes('FAILBATCH')) throw new Error('The fake AI fails this batch.');
  const entries = [];
  for (const [, ref, body] of text.matchAll(/<page ref="(P\d+)"[^>]*>\n([\s\S]*?)\n<\/page>/g)) {
    const lines = body!.split('\n').map((l) => l.trim()).filter(Boolean);
    const section = lines[0] ?? 'Other';
    for (const sentence of lines.slice(1).join(' ').split(/(?<=[.!?])\s+/)) {
      const match = /^(?:An? |The )?(.{2,40}?) (?:is|are) (.+)$/.exec(sentence.trim());
      if (!match) continue;
      entries.push({ section, term: match[1]!, text: sentence.trim(), source: { page: ref!, quote: sentence.trim() } });
    }
    if (body!.includes('INVENT')) {
      entries.push({ section, term: 'Invented term', text: 'Has no real source.', source: { page: ref!, quote: 'This sentence is on no page at all.' } });
    }
  }
  return { entries };
}

function fakeAnswer(text: string) {
  const question = questionOf(text);
  const wanted = words(question);
  let best: { ref: string; sentence: string; score: number } | null = null;
  for (const [, ref, body] of text.matchAll(/<page ref="(P\d+)"[^>]*>\n([\s\S]*?)\n<\/page>/g)) {
    for (const sentence of body!.split(/(?<=[.!?])\s+/)) {
      const score = words(sentence).filter((w) => wanted.includes(w)).length;
      if (!best || score > best.score) best = { ref: ref!, sentence: sentence.trim(), score };
    }
  }
  if (!best || best.score < 2) return { answerable: false, missing: wanted.slice(0, 3).join(' '), statements: [] };
  const statements = [{ text: `The material says: ${best.sentence}`, sources: [{ page: best.ref, quote: best.sentence }] }];
  if (question.includes('INVENT')) {
    statements.push({ text: 'This statement has no real source.', sources: [{ page: best.ref, quote: 'A sentence that is on no page at all.' }] });
  }
  return { answerable: true, missing: '', statements };
}

/** The sentences of the pages in a request, with their page refs. */
function pageSentences(text: string): { ref: string; sentence: string }[] {
  const result: { ref: string; sentence: string }[] = [];
  for (const [, ref, body] of text.matchAll(/<page ref="(P\d+)"[^>]*>\n([\s\S]*?)\n<\/page>/g)) {
    for (const sentence of body!.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/)) {
      if (sentence.trim()) result.push({ ref: ref!, sentence: sentence.trim() });
    }
  }
  return result;
}

/** Solves multiple choice and numeric exercises from the pages; accepts open ones. */
function fakeCheck(text: string) {
  const pages = pageSentences(text).map((s) => s.sentence).join(' ');
  const results = [...text.matchAll(/<exercise id="(E\d+)">\n([\s\S]*?)\n<\/exercise>/g)].map(([, id, json]) => {
    const exercise = JSON.parse(json!) as { type: string; prompt: string; options: string[] | null };
    const base = { id: id!, answerable_from_pages: true, chosen_option: null, value: null, solution_correct: null, rubric_fits: null, problem: '' };
    if (exercise.type === 'multiple_choice') {
      const chosen = (exercise.options ?? []).findIndex((o) => pages.includes(o));
      return { ...base, chosen_option: chosen >= 0 ? chosen : null };
    }
    if (exercise.type === 'numeric') {
      const quoted = /"([^"]+)"/.exec(exercise.prompt)?.[1] ?? '';
      return { ...base, value: quoted.split(' ').length };
    }
    return { ...base, solution_correct: true, rubric_fits: true };
  });
  return { results };
}

/** Full points per criterion if the answer shares two longer words with the model answer. */
function fakeGrade(text: string, photo: boolean) {
  const answer = photo ? 'Photo answer read by the fake AI.' : (/<student_answer>([\s\S]*?)<\/student_answer>/.exec(text)?.[1] ?? '');
  const solution = /<solution>([\s\S]*?)<\/solution>/.exec(text)?.[1] ?? '';
  const rubric = JSON.parse(/<rubric>([\s\S]*?)<\/rubric>/.exec(text)?.[1] ?? '[]') as { index: number; points: number }[];
  const readable = !answer.includes('UNREADABLE');
  const shared = words(answer).filter((w) => words(solution).includes(w)).length;
  const quote = answer.trim().slice(0, 40).trim();
  const criteria = rubric.map((r) => ({
    index: r.index,
    points: readable && shared >= 2 ? r.points : 0,
    quote: readable && shared >= 2 ? quote : '',
    comment: shared >= 2 ? 'Correct.' : 'Missing: the idea of the model answer.',
  }));
  const full = criteria.every((c, i) => c.points === rubric[i]!.points);
  return {
    readable,
    unsure: false,
    transcript: photo ? answer : '',
    summary: !readable ? 'Could not read the answer' : full ? 'All points' : 'Some points missing',
    criteria,
  };
}

/** Plans questions of 5 points (the last one takes the rest), the allowed types in turn. */
function fakePlan(text: string) {
  const exam = JSON.parse(/<exam>([\s\S]*?)<\/exam>/.exec(text)?.[1] ?? '{}') as { total_points: number; types: string[] };
  const topics = JSON.parse(/<topics>([\s\S]*?)<\/topics>/.exec(text)?.[1] ?? '[]') as { id: string }[];
  const questions = [];
  for (let left = exam.total_points, i = 0; left > 0; i++) {
    const points = left < 10 ? left : 5;
    questions.push({ type: exam.types[i % exam.types.length], points, topic_id: topics[i % Math.max(1, topics.length)]?.id ?? null, focus: `Part ${i + 1}` });
    left -= points;
  }
  return { questions };
}
