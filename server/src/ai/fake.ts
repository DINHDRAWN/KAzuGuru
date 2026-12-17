import type { z } from 'zod';
import { estimateInputTokens } from './prices.ts';
import type { AiModelRole, AiProvider, AiRequest, AiUsage } from './provider.ts';

/**
 * For tests only (AI_PROVIDER=fake): answers without the network and without a key, at fixed
 * fake prices, so the monthly limit can be tested. It never contains course material of its own.
 *
 * - Reading a page image returns a fixed sentence.
 * - Matching pages: a page covers each allowed topic whose name appears in its text.
 * - Search terms: the longer words of the question.
 * - Answers: the sentence of the given pages that shares the most longer words with the question,
 *   quoted as its source; with fewer than two shared words the pages do not answer it. A question
 *   containing "INVENT" also gets a statement with an invented quote, which the check must remove.
 */
export class FakeProvider implements AiProvider {
  calls = 0;
  /** Every request, so tests can see what the AI was given. */
  readonly requests: AiRequest[] = [];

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
  return { search_terms: words(questionOf(text)).slice(0, 12), topic_ids: [] };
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
