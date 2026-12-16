import type { z } from 'zod';

/**
 * The provider layer (SPEC, AI design). Every AI call goes through one interface with two
 * functions; adapters for a provider implement it. Code outside src/ai never calls a provider
 * directly, only through `Ai` (ai.ts), which also enforces the monthly limit (rule 6).
 */

export type AiModelRole = 'labels' | 'main';

export type AiContent =
  | { type: 'text'; text: string }
  | { type: 'image'; mime: 'image/png' | 'image/jpeg' | 'image/webp'; data: Buffer };

export interface AiRequest {
  /** labels: the cheaper model for reading and matching pages; main: exercises and grading. */
  role: AiModelRole;
  system: string;
  content: AiContent[];
  maxTokens: number;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
}

export interface AiProvider {
  /** The model id behind a role, for prices and the usage log. */
  modelId(role: AiModelRole): string;
  generateText(request: AiRequest): Promise<{ text: string; usage: AiUsage }>;
  generateStructured<T>(request: AiRequest, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }>;
}

/** The AI declined the request; the text says so to the user. */
export class AiRefusedError extends Error {
  constructor() {
    super('The AI declined this request.');
    this.name = 'AiRefusedError';
  }
}

/** No API key on the server yet. */
export class AiNotSetUpError extends Error {
  constructor() {
    super('The AI is not set up yet. Add an API key on the mini PC.');
    this.name = 'AiNotSetUpError';
  }
}

/** The answer could not be used (cut off, or not in the required form). */
export class AiAnswerError extends Error {
  constructor(reason: string) {
    super(`The AI answer could not be used: ${reason}.`);
    this.name = 'AiAnswerError';
  }
}
