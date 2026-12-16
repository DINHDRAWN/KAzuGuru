import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import type { AiConfig } from '../config.ts';
import {
  AiAnswerError,
  AiRefusedError,
  type AiContent,
  type AiModelRole,
  type AiProvider,
  type AiRequest,
  type AiUsage,
} from './provider.ts';

/** The Claude API adapter (SPEC, AI provider: Claude API, behind a layer that allows others). */
export class AnthropicProvider implements AiProvider {
  private readonly client: Anthropic;
  private readonly config: AiConfig;

  constructor(config: AiConfig, apiKey: string) {
    this.config = config;
    // The SDK retries rate limits and server errors itself.
    this.client = new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000 });
  }

  modelId(role: AiModelRole): string {
    return role === 'labels' ? this.config.modelLabels : this.config.modelMain;
  }

  private params(request: AiRequest) {
    return {
      model: this.modelId(request.role),
      max_tokens: request.maxTokens,
      system: request.system,
      messages: [{ role: 'user' as const, content: request.content.map(toBlock) }],
    };
  }

  async generateText(request: AiRequest): Promise<{ text: string; usage: AiUsage }> {
    const response = await this.client.messages.create({
      ...this.params(request),
      output_config: { effort: effortFor(request.role) },
    });
    check(response.stop_reason);
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    return { text, usage: usageOf(response.usage) };
  }

  async generateStructured<T>(request: AiRequest, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }> {
    const response = await this.client.messages.parse({
      ...this.params(request),
      output_config: { effort: effortFor(request.role), format: zodOutputFormat(schema) },
    });
    check(response.stop_reason);
    if (response.parsed_output == null) throw new AiAnswerError('not in the required form');
    return { data: response.parsed_output as T, usage: usageOf(response.usage) };
  }
}

/** Reading and matching pages is simple work; exercises and grading need more thought. */
function effortFor(role: AiModelRole): 'low' | 'high' {
  return role === 'labels' ? 'low' : 'high';
}

function toBlock(part: AiContent): Anthropic.ContentBlockParam {
  if (part.type === 'text') return { type: 'text', text: part.text };
  return { type: 'image', source: { type: 'base64', media_type: part.mime, data: part.data.toString('base64') } };
}

function check(stopReason: string | null): void {
  if (stopReason === 'refusal') throw new AiRefusedError();
  if (stopReason === 'max_tokens') throw new AiAnswerError('it was cut off');
}

function usageOf(usage: Anthropic.Usage): AiUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
  };
}
