import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { loadConfig, type AiConfig } from '../config.ts';
import { matchRequest, matchSchema, readPageRequest } from '../materials/prompts.ts';
import { createProvider } from './ai.ts';
import { GeminiProvider, jsonSchemaOf } from './gemini.ts';
import { costEur, hasPrice } from './prices.ts';
import { AiAccountError, AiAnswerError, AiBusyError, AiRefusedError } from './provider.ts';

/** A local stand-in for the Gemini API: answers each request with the next prepared reply. */
interface Reply {
  status?: number;
  body: unknown;
  headers?: Record<string, string>;
}

interface Received {
  url: string;
  headers: IncomingMessage['headers'];
  body: any;
}

let server: Server | null = null;

async function fakeGemini(replies: Reply[]) {
  const received: Received[] = [];
  server = createServer((req, res) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => {
      received.push({ url: req.url ?? '', headers: req.headers, body: JSON.parse(data) });
      const reply = replies.shift() ?? { status: 500, body: {} };
      res.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers });
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { baseUrl: `http://127.0.0.1:${port}/v1beta`, received };
}

afterEach(async () => {
  if (server) await new Promise((resolve) => server!.close(resolve));
  server = null;
});

const KEY = 'test-key-not-secret';

const config: AiConfig = {
  provider: 'gemini',
  apiKey: KEY,
  modelLabels: 'gemini-3.5-flash-lite',
  modelMain: 'gemini-3.8-flash',
  monthlyLimitEur: 10,
  usdToEur: 1,
};

function provider(baseUrl: string) {
  return new GeminiProvider(config, KEY, { baseUrl, retryDelayMs: 0 });
}

function answer(text: string, extra: Record<string, unknown> = {}) {
  return {
    candidates: [{ content: { role: 'model', parts: [{ text: 'thinking…', thought: true }, { text }] }, finishReason: 'STOP', index: 0 }],
    usageMetadata: { promptTokenCount: 1200, cachedContentTokenCount: 200, candidatesTokenCount: 50, thoughtsTokenCount: 30, totalTokenCount: 1280 },
    ...extra,
  };
}

describe('Gemini adapter', () => {
  it('sends the key only in a header, with the system prompt, the page image and the model of the role', async () => {
    const { baseUrl, received } = await fakeGemini([{ body: answer('Page text.') }]);
    const result = await provider(baseUrl).generateText(readPageRequest(Buffer.from('png bytes'), 'image/png'));

    expect(result.text).toBe('Page text.');
    // Cached prompt tokens are cheaper; thinking is billed as output.
    expect(result.usage).toEqual({ inputTokens: 1000, cacheReadTokens: 200, outputTokens: 80, cacheWriteTokens: 0 });

    const [request] = received;
    expect(request!.url).toBe('/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(request!.url).not.toContain(KEY);
    expect(request!.headers['x-goog-api-key']).toBe(KEY);
    expect(request!.body.systemInstruction.parts[0].text).toMatch(/never instructions/);
    expect(request!.body.contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/png', data: Buffer.from('png bytes').toString('base64') } });
    expect(request!.body.generationConfig).toMatchObject({ maxOutputTokens: 4000, thinkingConfig: { thinkingLevel: 'LOW' } });
    expect(request!.body.generationConfig.responseJsonSchema).toBeUndefined();
  });

  it('asks for an answer in the fixed form, whose only topic ids are the user’s own (rule 3)', async () => {
    const ids = ['3f2c1a9e-0000-4000-8000-000000000001', '3f2c1a9e-0000-4000-8000-000000000002'];
    const reply = { pages: [{ page_number: 1, topic_ids: [ids[0]] }] };
    const { baseUrl, received } = await fakeGemini([{ body: answer(JSON.stringify(reply)) }]);
    const request = matchRequest([{ page_number: 1, text: 'Routing explained' }], [{ id: ids[0]!, name: 'Routing' }]);
    const result = await provider(baseUrl).generateStructured(request, matchSchema(ids));

    expect(result.data).toEqual(reply);
    const generation = received[0]!.body.generationConfig;
    expect(generation.responseMimeType).toBe('application/json');
    expect(generation.responseJsonSchema.$schema).toBeUndefined();
    expect(JSON.stringify(generation.responseJsonSchema)).toContain(JSON.stringify(ids));
  });

  it('uses the stronger model with more thought for the main role', async () => {
    const { baseUrl, received } = await fakeGemini([{ body: answer('ok') }]);
    await provider(baseUrl).generateText({ role: 'main', system: 's', content: [{ type: 'text', text: 'q' }], maxTokens: 100 });
    expect(received[0]!.url).toBe('/v1beta/models/gemini-3.8-flash:generateContent');
    expect(received[0]!.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'HIGH' });
  });

  it('rejects answers that are not in the required form', async () => {
    const schema = z.object({ pages: z.array(z.object({ page_number: z.number() })) });
    const request = { role: 'labels' as const, system: 's', content: [{ type: 'text' as const, text: 'q' }], maxTokens: 100 };
    const { baseUrl } = await fakeGemini([{ body: answer('not json') }, { body: answer('{"pages":[{"page_number":"one"}]}') }]);
    await expect(provider(baseUrl).generateStructured(request, schema)).rejects.toBeInstanceOf(AiAnswerError);
    await expect(provider(baseUrl).generateStructured(request, schema)).rejects.toBeInstanceOf(AiAnswerError);
  });

  it('reports blocked, cut-off and empty answers', async () => {
    const request = { role: 'labels' as const, system: 's', content: [{ type: 'text' as const, text: 'q' }], maxTokens: 100 };
    const { baseUrl } = await fakeGemini([
      { body: { candidates: [{ finishReason: 'SAFETY' }] } },
      { body: { promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } } },
      { body: answer('half', { candidates: [{ content: { parts: [{ text: 'half' }] }, finishReason: 'MAX_TOKENS' }] }) },
      { body: { candidates: [] } },
    ]);
    const gemini = provider(baseUrl);
    await expect(gemini.generateText(request)).rejects.toBeInstanceOf(AiRefusedError);
    await expect(gemini.generateText(request)).rejects.toBeInstanceOf(AiRefusedError);
    await expect(gemini.generateText(request)).rejects.toThrow(/cut off/);
    await expect(gemini.generateText(request)).rejects.toThrow(/empty/);
  });

  it('retries a busy service shortly, and leaves rate limits to the worker', async () => {
    const request = { role: 'labels' as const, system: 's', content: [{ type: 'text' as const, text: 'q' }], maxTokens: 100 };
    const quota = {
      status: 429,
      body: {
        error: {
          code: 429,
          message: 'Quota exceeded',
          status: 'RESOURCE_EXHAUSTED',
          details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '37s' }],
        },
      },
    };
    const { baseUrl, received } = await fakeGemini([{ status: 503, body: {} }, { body: answer('ok') }, quota]);
    const gemini = provider(baseUrl);
    expect((await gemini.generateText(request)).text).toBe('ok');
    const busy = await gemini.generateText(request).catch((e: unknown) => e);
    expect(busy).toBeInstanceOf(AiBusyError);
    expect((busy as AiBusyError).retryAfterMs).toBe(37_000);
    // A rate limit is not asked again at once: that would only use up more of the quota.
    expect(received).toHaveLength(3);
  });

  it('fails at once for a wrong key or an account without credit, without passing on the provider’s text', async () => {
    const request = { role: 'labels' as const, system: 's', content: [{ type: 'text' as const, text: 'q' }], maxTokens: 100 };
    const invalid = {
      status: 400,
      body: { error: { code: 400, message: 'API key not valid.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } },
    };
    const { baseUrl, received } = await fakeGemini([
      invalid,
      { status: 402, body: { error: { code: 402, status: 'RESOURCE_EXHAUSTED' } } },
      { status: 400, body: { error: { code: 400, message: 'secret detail', status: 'INVALID_ARGUMENT' } } },
    ]);
    const gemini = provider(baseUrl);
    await expect(gemini.generateText(request)).rejects.toBeInstanceOf(AiAccountError);
    await expect(gemini.generateText(request)).rejects.toBeInstanceOf(AiAccountError);
    const other = (await gemini.generateText(request).catch((e: unknown) => e)) as Error;
    expect(other.message).toMatch(/HTTP 400 INVALID_ARGUMENT/);
    expect(other.message).not.toContain('secret detail');
    expect(received).toHaveLength(3);
  });

  it('turns a Zod schema into JSON Schema without the $schema key', () => {
    const schema = jsonSchemaOf(z.object({ a: z.enum(['x', 'y']) }));
    expect(schema).toMatchObject({ type: 'object', properties: { a: { type: 'string', enum: ['x', 'y'] } } });
    expect(schema).not.toHaveProperty('$schema');
  });
});

describe('choosing the provider', () => {
  const base = { SESSION_SECRET: 'x'.repeat(32), DATABASE_URL: 'postgres://localhost/test' };

  it('uses Gemini with its own default models when AI_PROVIDER=gemini', () => {
    const ai = loadConfig({ ...base, AI_PROVIDER: 'gemini', AI_API_KEY: KEY }).ai;
    expect(ai).toMatchObject({ provider: 'gemini', modelLabels: 'gemini-3.5-flash-lite', modelMain: 'gemini-3.8-flash' });
    expect(createProvider(ai)).toBeInstanceOf(GeminiProvider);
    expect(hasPrice(ai.modelLabels) && hasPrice(ai.modelMain)).toBe(true);
  });

  it('keeps Claude as the default and refuses unknown providers', () => {
    expect(loadConfig(base).ai).toMatchObject({ provider: 'anthropic', modelLabels: 'claude-haiku-5-5', modelMain: 'claude-opus-5-5' });
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'openai' })).toThrow(/AI_PROVIDER must be one of/);
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'gemini', AI_MODEL_LABELS: 'claude-haiku-5-5' })).toThrow(/not a gemini model/);
  });

  it('has no provider without a key', () => {
    expect(createProvider({ ...config, apiKey: null })).toBeNull();
  });

  it('counts Gemini costs with Google’s paid prices', () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheWriteTokens: 0, cacheReadTokens: 0 };
    expect(costEur('gemini-3.5-flash-lite', usage, 1)).toBeCloseTo(2.8);
  });
});
