import type { AiRequest, AiUsage } from './provider.ts';

/**
 * Prices in US dollars per million tokens (Anthropic first-party rates). A model without a price
 * is never called: its cost could not be held under the monthly limit (rule 6).
 */
interface Price {
  input: number;
  output: number;
  /** Some models cost more for very long prompts. */
  longPrompt?: { above: number; input: number; output: number };
}

const PRICES: Record<string, Price> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, longPrompt: { above: 100_000, input: 0.5, output: 2.5 } },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-opus-5-5': { input: 4, output: 20 },
  // The fake provider of the tests: fixed fake prices, high enough to reach small limits.
  fake: { input: 1, output: 5 },
};

/** Writing to the prompt cache costs more than input, reading from it less; counted generously. */
const CACHE_WRITE_FACTOR = 1.25;
const CACHE_READ_FACTOR = 0.1;

export function hasPrice(model: string): boolean {
  return model in PRICES;
}

/** Cost of a call in euros. */
export function costEur(model: string, usage: AiUsage, usdToEur: number): number {
  const price = PRICES[model];
  if (!price) throw new Error(`No price for model ${model}`);
  const prompt = usage.inputTokens + usage.cacheWriteTokens + usage.cacheReadTokens;
  const rate = price.longPrompt && prompt > price.longPrompt.above ? price.longPrompt : price;
  const usd =
    (usage.inputTokens * rate.input +
      usage.cacheWriteTokens * rate.input * CACHE_WRITE_FACTOR +
      usage.cacheReadTokens * rate.input * CACHE_READ_FACTOR +
      usage.outputTokens * rate.output) /
    1_000_000;
  return usd * usdToEur;
}

/** Tokens an image counts as, at most, at the size pages are rendered. */
export const IMAGE_TOKENS = 1_800;

/**
 * A generous estimate of a request's input tokens: one token per three characters (real text
 * averages about four) plus a fixed amount per image.
 */
export function estimateInputTokens(request: Pick<AiRequest, 'system' | 'content'>): number {
  let tokens = Math.ceil(request.system.length / 3) + 50;
  for (const part of request.content) tokens += part.type === 'text' ? Math.ceil(part.text.length / 3) : IMAGE_TOKENS;
  return tokens;
}

/** The most a request can cost: its estimated input and every output token it may use. */
export function maxCostEur(model: string, request: AiRequest, usdToEur: number): number {
  return costEur(
    model,
    { inputTokens: estimateInputTokens(request), outputTokens: request.maxTokens, cacheWriteTokens: 0, cacheReadTokens: 0 },
    usdToEur,
  );
}
