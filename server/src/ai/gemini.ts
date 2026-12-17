import { z } from 'zod';
import type { AiConfig } from '../config.ts';
import {
  AiAccountError,
  AiAnswerError,
  AiBusyError,
  AiRefusedError,
  type AiContent,
  type AiModelRole,
  type AiProvider,
  type AiRequest,
  type AiUsage,
} from './provider.ts';

/**
 * The Gemini API adapter (Google AI Studio keys), over plain HTTPS without an SDK. Uses
 * generateContent, which Google documents as supported but "legacy" next to its newer
 * Interactions API.
 *
 * The key is sent only in a header, never in the URL, so it cannot end up in a log (rule 5).
 * Nothing from a request or an answer is put into an error message.
 */

export const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta';

/** Short retries for a busy service (not for rate limits); longer waits are the worker's job (AiBusyError). */
const RETRIES = 2;
const TIMEOUT_MS = 120_000;

export interface GeminiOptions {
  /** For tests: a local fake of the API. */
  baseUrl?: string;
  /** For tests: no waiting between retries. */
  retryDelayMs?: number;
}

/** Finish reasons that mean the answer was blocked for its content. */
const BLOCKED = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
  'IMAGE_RECITATION',
]);

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    cachedContentTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
}

export class GeminiProvider implements AiProvider {
  private readonly config: AiConfig;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly retryDelayMs: number;

  constructor(config: AiConfig, apiKey: string, options: GeminiOptions = {}) {
    this.config = config;
    this.apiKey = apiKey;
    this.baseUrl = options.baseUrl ?? GEMINI_URL;
    this.retryDelayMs = options.retryDelayMs ?? 1000;
  }

  modelId(role: AiModelRole): string {
    return role === 'labels' ? this.config.modelLabels : this.config.modelMain;
  }

  async generateText(request: AiRequest): Promise<{ text: string; usage: AiUsage }> {
    const response = await this.call(request, {});
    return { text: textOf(response), usage: usageOf(response) };
  }

  async generateStructured<T>(request: AiRequest, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }> {
    const response = await this.call(request, {
      responseMimeType: 'application/json',
      responseJsonSchema: jsonSchemaOf(schema),
    });
    let json: unknown;
    try {
      json = JSON.parse(textOf(response));
    } catch {
      throw new AiAnswerError('not in the required form');
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new AiAnswerError('not in the required form');
    return { data: parsed.data, usage: usageOf(response) };
  }

  private async call(request: AiRequest, format: Record<string, unknown>): Promise<GeminiResponse> {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: 'user', parts: request.content.map(toPart) }],
      generationConfig: {
        maxOutputTokens: request.maxTokens,
        // Reading and matching pages is simple work; exercises and grading need more thought.
        thinkingConfig: { thinkingLevel: request.role === 'labels' ? 'LOW' : 'HIGH' },
        ...format,
      },
    });
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.modelId(request.role))}:generateContent`;

    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
          body,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        if (attempt < RETRIES) {
          await this.wait(attempt);
          continue;
        }
        throw new Error('The Gemini API could not be reached.');
      }
      if (res.ok) {
        const response = (await res.json()) as GeminiResponse;
        check(response);
        return response;
      }
      const status = res.status;
      const error = await errorOf(res);
      // A rate limit or used-up quota: asking again at once would only use up more of it, so the
      // worker waits as long as Google asks.
      if (status === 429) throw new AiBusyError(retryAfterMs(res, error));
      // A busy service: retry shortly, then let the worker wait longer.
      if (status >= 500) {
        if (attempt < RETRIES) {
          await this.wait(attempt);
          continue;
        }
        if (status === 503) throw new AiBusyError(retryAfterMs(res, error));
        throw new Error(`The Gemini API failed (HTTP ${status}).`);
      }
      // A wrong key, no credit left, or the free tier not offered here: trying again does not help.
      if (status === 401 || status === 402 || status === 403 || error.reason === 'API_KEY_INVALID' || error.status === 'FAILED_PRECONDITION') {
        throw new AiAccountError();
      }
      throw new Error(`The Gemini API refused the request (HTTP ${status}${error.status ? ` ${error.status}` : ''}).`);
    }
  }

  private wait(attempt: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * 2 ** attempt));
  }
}

/** Zod's JSON Schema, without the keys Gemini's subset of JSON Schema does not need. */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

function toPart(part: AiContent) {
  if (part.type === 'text') return { text: part.text };
  return { inlineData: { mimeType: part.mime, data: part.data.toString('base64') } };
}

function check(response: GeminiResponse): void {
  if (response.promptFeedback?.blockReason) throw new AiRefusedError();
  const candidate = response.candidates?.[0];
  if (!candidate) throw new AiAnswerError('it was empty');
  const reason = candidate.finishReason ?? 'STOP';
  if (BLOCKED.has(reason)) throw new AiRefusedError();
  if (reason === 'MAX_TOKENS') throw new AiAnswerError('it was cut off');
  if (reason !== 'STOP') throw new AiAnswerError(`it ended early (${reason})`);
}

/** The answer's text, without the model's thoughts. */
function textOf(response: GeminiResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts.flatMap((p) => (p.thought || typeof p.text !== 'string' ? [] : [p.text])).join('');
}

/** Thinking is billed as output. The prompt count includes tokens read from Google's cache. */
function usageOf(response: GeminiResponse): AiUsage {
  const u = response.usageMetadata ?? {};
  const cached = u.cachedContentTokenCount ?? 0;
  return {
    inputTokens: Math.max(0, (u.promptTokenCount ?? 0) - cached),
    outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
    cacheWriteTokens: 0,
    cacheReadTokens: cached,
  };
}

interface ErrorInfo {
  status?: string;
  reason?: string;
  retryDelay?: string;
}

/** Only the error's codes; its message is never used, so nothing from the request is passed on. */
async function errorOf(res: Response): Promise<ErrorInfo> {
  try {
    const body = (await res.json()) as {
      error?: { status?: string; details?: { '@type'?: string; reason?: string; retryDelay?: string }[] };
    };
    const details = body.error?.details ?? [];
    return {
      status: body.error?.status,
      reason: details.find((d) => d.reason)?.reason,
      retryDelay: details.find((d) => d.retryDelay)?.retryDelay,
    };
  } catch {
    return {};
  }
}

/** How long to wait after a rate limit: from the answer if it says so, otherwise a minute. */
function retryAfterMs(res: Response, error: ErrorInfo): number {
  const header = Number(res.headers.get('retry-after'));
  if (header > 0) return header * 1000;
  const delay = /^(\d+(?:\.\d+)?)s$/.exec(error.retryDelay ?? '');
  if (delay) return Number(delay[1]) * 1000;
  return 60_000;
}
