import type { z } from 'zod';
import { estimateInputTokens } from './prices.ts';
import type { AiModelRole, AiProvider, AiRequest, AiUsage } from './provider.ts';

/**
 * For tests only (AI_PROVIDER=fake): answers without the network and without a key, at fixed
 * fake prices, so the monthly limit can be tested. It never contains course material of its own.
 *
 * - Reading a page image returns a fixed sentence.
 * - Matching pages: a page covers each allowed topic whose name appears in its text.
 */
export class FakeProvider implements AiProvider {
  calls = 0;

  modelId(_role: AiModelRole): string {
    return 'fake';
  }

  private usage(request: AiRequest): AiUsage {
    return { inputTokens: estimateInputTokens(request), outputTokens: 200, cacheWriteTokens: 0, cacheReadTokens: 0 };
  }

  async generateText(request: AiRequest): Promise<{ text: string; usage: AiUsage }> {
    this.calls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { text: 'Text read by the AI from the page image.', usage: this.usage(request) };
  }

  async generateStructured<T>(request: AiRequest, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }> {
    this.calls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    const text = request.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n');
    const topics = JSON.parse(/<topics>([\s\S]*?)<\/topics>/.exec(text)?.[1] ?? '[]') as { id: string; name: string }[];
    const pages = [...text.matchAll(/<page number="(\d+)">([\s\S]*?)<\/page>/g)].map(([, number, body]) => ({
      page_number: Number(number),
      topic_ids: topics.filter((t) => body!.toLowerCase().includes(t.name.toLowerCase())).map((t) => t.id),
    }));
    return { data: schema.parse({ pages }), usage: this.usage(request) };
  }
}
