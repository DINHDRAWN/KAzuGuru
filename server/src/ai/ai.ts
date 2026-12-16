import { randomUUID } from 'node:crypto';
import { AI_PURPOSES, type AiPurpose } from '@kazuguru/shared';
import type { z } from 'zod';
import type { AiConfig } from '../config.ts';
import { lockChanges, transaction, type Db, type Tx } from '../db/db.ts';
import { serverStamps, serverUpdate } from '../sync/server-write.ts';
import { AnthropicProvider } from './anthropic.ts';
import { FakeProvider } from './fake.ts';
import { GeminiProvider } from './gemini.ts';
import { costEur, hasPrice, maxCostEur } from './prices.ts';
import { AiNotSetUpError, type AiProvider, type AiRequest, type AiUsage } from './provider.ts';

/** The monthly limit is reached (SPEC, Cost: at 100%, AI features stop). */
export class BudgetExceededError extends Error {
  constructor() {
    super('The monthly AI limit is reached.');
    this.name = 'BudgetExceededError';
  }
}

export function createProvider(config: AiConfig): AiProvider | null {
  if (config.provider === 'fake') return new FakeProvider();
  if (!config.apiKey) return null;
  return config.provider === 'gemini' ? new GeminiProvider(config, config.apiKey) : new AnthropicProvider(config, config.apiKey);
}

/** The month of a time in the server's time zone, and when it began. */
export function monthOf(date = new Date()): { key: string; start: Date } {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  return { key: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`, start };
}

const round = (eur: number) => Math.round(eur * 1_000_000) / 1_000_000;

/**
 * The only way to call the AI (rule 6). Every call first reserves the most it can cost; if that
 * would pass the monthly limit, the call does not happen. The actual cost replaces the
 * reservation when the answer arrives. Calls running at the same time therefore cannot pass
 * the limit together.
 */
export class Ai {
  private readonly db: Db;
  private readonly provider: AiProvider | null;
  private readonly config: AiConfig;
  private readonly onBudgetChange: (userId: string) => void;

  constructor(db: Db, provider: AiProvider | null, config: AiConfig, onBudgetChange: (userId: string) => void = () => {}) {
    this.db = db;
    this.provider = provider;
    this.config = config;
    this.onBudgetChange = onBudgetChange;
  }

  get available(): boolean {
    return this.provider !== null;
  }

  async text(userId: string, purpose: AiPurpose, request: AiRequest): Promise<string> {
    return (await this.budgeted(userId, purpose, request, (p) => p.generateText(request))).text;
  }

  async structured<T>(userId: string, purpose: AiPurpose, request: AiRequest, schema: z.ZodType<T>): Promise<T> {
    return (await this.budgeted(userId, purpose, request, (p) => p.generateStructured(request, schema))).data;
  }

  /** What a request will cost at most, in euros. */
  maxCost(request: AiRequest): number {
    if (!this.provider) return 0;
    return maxCostEur(this.provider.modelId(request.role), request, this.config.usdToEur);
  }

  private async budgeted<R extends { usage: AiUsage }>(
    userId: string,
    purpose: AiPurpose,
    request: AiRequest,
    call: (provider: AiProvider) => Promise<R>,
  ): Promise<R> {
    const provider = this.provider;
    if (!provider) throw new AiNotSetUpError();
    const model = provider.modelId(request.role);
    if (!hasPrice(model)) {
      throw new AiNotSetUpError(`The AI model ${model} has no price in the app, so it is not used. Choose another model on the mini PC.`);
    }
    const reservation = maxCostEur(model, request, this.config.usdToEur);
    const usageId = await this.reserve(userId, purpose, model, reservation);
    try {
      const result = await call(provider);
      const actual = costEur(model, result.usage, this.config.usdToEur);
      await this.db.query(
        `update ai_usage set cost = $2, input_tokens = $3, output_tokens = $4, status = 'done', updated_at = now() where id = $1`,
        [usageId, actual, result.usage.inputTokens + result.usage.cacheWriteTokens + result.usage.cacheReadTokens, result.usage.outputTokens],
      );
      return result;
    } catch (error) {
      // A call that failed before an answer is not billed.
      await this.db.query(`update ai_usage set cost = 0, status = 'failed', updated_at = now() where id = $1`, [usageId]);
      throw error;
    } finally {
      await this.refreshBudget(userId);
    }
  }

  private async reserve(userId: string, purpose: AiPurpose, model: string, cost: number): Promise<string> {
    return transaction(this.db, async (tx) => {
      // One reservation at a time, so two calls cannot both fit into the last bit of the limit.
      await tx.query('select pg_advisory_xact_lock(4)');
      const { limit, spent } = await this.spending(tx, userId);
      if (spent + cost > limit) throw new BudgetExceededError();
      const id = randomUUID();
      await tx.query(`insert into ai_usage (id, user_id, purpose, model, cost, status) values ($1, $2, $3, $4, $5, 'reserved')`, [
        id,
        userId,
        purpose,
        model,
        cost,
      ]);
      return id;
    });
  }

  /** The limit of the account and what this month's calls cost, reservations included. */
  async spending(db: Db | Tx, userId: string): Promise<{ limit: number; spent: number; byPurpose: Record<AiPurpose, number> }> {
    const account = await db.query<{ ai_limit_eur: number | null }>('select ai_limit_eur from accounts where id = $1', [userId]);
    const limit = account.rows[0]?.ai_limit_eur ?? this.config.monthlyLimitEur;
    const rows = await db.query<{ purpose: AiPurpose; cost: number }>(
      `select purpose, sum(cost)::float8 as cost from ai_usage where user_id = $1 and created_at >= $2 group by purpose`,
      [userId, monthOf().start],
    );
    const byPurpose = Object.fromEntries(AI_PURPOSES.map((p) => [p, 0])) as Record<AiPurpose, number>;
    for (const row of rows.rows) byPurpose[row.purpose] = round(row.cost);
    return { limit, spent: round(Object.values(byPurpose).reduce((a, b) => a + b, 0)), byPurpose };
  }

  /** Whether a request of this size fits into what is left this month. */
  async fits(userId: string, cost: number): Promise<boolean> {
    const { limit, spent } = await this.spending(this.db, userId);
    return spent + cost <= limit;
  }

  /** Keeps this month's synced spending record up to date, for the AI spending screen. */
  async refreshBudget(userId: string): Promise<void> {
    const changed = await transaction(this.db, async (tx) => {
      const { limit, spent, byPurpose } = await this.spending(tx, userId);
      const month = monthOf().key;
      const existing = await tx.query<{ id: string; limit_eur: number; spent_eur: number; spent_by_purpose: Record<string, number> }>(
        'select id, limit_eur, spent_eur, spent_by_purpose from ai_budgets where user_id = $1 and month = $2',
        [userId, month],
      );
      const row = existing.rows[0];
      if (!row) {
        await lockChanges(tx);
        const fields = ['month', 'limit_eur', 'spent_eur', 'spent_by_purpose', 'created_at'];
        await tx.query(
          `insert into ai_budgets (id, user_id, month, limit_eur, spent_eur, spent_by_purpose, field_times)
           values ($1, $2, $3, $4, $5, $6, $7) on conflict (user_id, month) do nothing`,
          [randomUUID(), userId, month, limit, spent, byPurpose, serverStamps(fields)],
        );
        return true;
      }
      // Only the fields that really changed get a new change time.
      const changes: Record<string, unknown> = {};
      if (row.limit_eur !== limit) changes.limit_eur = limit;
      if (row.spent_eur !== spent) changes.spent_eur = spent;
      if (!AI_PURPOSES.every((p) => (row.spent_by_purpose[p] ?? 0) === byPurpose[p])) changes.spent_by_purpose = byPurpose;
      if (Object.keys(changes).length === 0) return false;
      await serverUpdate(tx, 'ai_budgets', { id: row.id }, changes);
      return true;
    });
    if (changed) this.onBudgetChange(userId);
  }

  /** The user changed the monthly limit on the AI spending screen. */
  async setLimit(userId: string, limitEur: number): Promise<void> {
    await this.db.query('update accounts set ai_limit_eur = $2 where id = $1', [userId, limitEur]);
    await this.refreshBudget(userId);
  }
}
