import { BudgetExceededError } from '../ai/ai.ts';
import { AiAccountError, AiAnswerError, AiBusyError, AiNotSetUpError, AiRefusedError } from '../ai/provider.ts';
import { serverUpdate } from '../sync/server-write.ts';
import { ExtractError } from './extract.ts';
import { runJob, type JobRow, type WorkContext } from './process.ts';
import { answerFailed } from '../ask/answer.ts';

type Log = { warn: (o: object, msg: string) => void; info: (o: object, msg: string) => void };

/** Errors that will not go away by trying again soon. */
function permanent(error: unknown): boolean {
  return (
    error instanceof ExtractError ||
    error instanceof AiNotSetUpError ||
    error instanceof AiAccountError ||
    error instanceof AiRefusedError
  );
}

/** The reason of a failure, in words for the user (C3). */
export function userMessage(error: unknown, about: 'file' | 'question' = 'file'): string {
  if (about === 'question' && error instanceof AiRefusedError) return 'The AI declined to answer this question.';
  if (error instanceof ExtractError) return 'The file could not be read. Check that it opens on your computer, then add it again.';
  if (error instanceof AiNotSetUpError || error instanceof AiAccountError) return error.message;
  if (error instanceof AiRefusedError) return 'The AI declined to read this file.';
  if (error instanceof AiAnswerError) return 'The AI answer could not be used. Try again.';
  return 'The AI could not be reached. Try again later.';
}

const MAX_ATTEMPTS = 3;
const LIMIT_REACHED = 'The monthly AI limit is reached. Raise it under Settings › AI spending, or wait until next month.';
const TICK_MS = 2000;
/** A job stopped by the monthly limit looks again this often, so it continues next month by itself. */
const BUDGET_RECHECK_MS = 10 * 60_000;
/** Waits after a rate limit: at least a minute, at most an hour, then the provider is asked again. */
const BUSY_MIN_MS = 60_000;
const BUSY_MAX_MS = 60 * 60_000;
/** A question waits for a busy provider only briefly; then it gets an answer saying why not. */
const QUESTION_WAIT_MS = 2 * 60_000;
const QUESTION_MIN_WAIT_MS = 10_000;
const PROVIDER_BUSY =
  'The AI provider is busy, or its free quota is used up for now. Try again later; a free daily quota starts again each day.';

/**
 * Runs server jobs one after the other (SPEC: the server keeps working when the app is closed).
 * Jobs survive restarts: one that was running continues where it stopped.
 */
export class Worker {
  private readonly ctx: WorkContext;
  private readonly log: Log;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | null = null;
  private again = false;
  private started = false;

  constructor(ctx: WorkContext, log: Log) {
    this.ctx = ctx;
    this.log = log;
  }

  async start(): Promise<void> {
    this.started = true;
    await this.ctx.db.query(`update jobs set status = 'queued', updated_at = now() where status = 'running'`);
    this.timer = setInterval(() => this.nudge(), TICK_MS);
    this.timer.unref();
    this.nudge();
  }

  stop(): void {
    this.started = false;
    clearInterval(this.timer);
  }

  /** Look for work now. Only once started; tests call drain() themselves. */
  nudge(): void {
    if (!this.started) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = this.drain().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        this.nudge();
      }
    });
  }

  /** Runs every job that is due, and resolves when none is left. Used by tests too. */
  async drain(): Promise<void> {
    await this.ctx.db.query(
      `update jobs set status = 'queued', updated_at = now() where status = 'waiting_for_budget' and run_after <= now()`,
    );
    for (;;) {
      const claimed = await this.ctx.db.query<JobRow>(
        `update jobs set status = 'running', updated_at = now()
          where id = (select id from jobs where status = 'queued' and run_after <= now() and deleted_at is null
                      order by created_at limit 1 for update skip locked)
          returning id, user_id, kind, material_id, topic_id, message_id, attempts`,
      );
      const job = claimed.rows[0];
      if (!job) return;
      await this.run(job);
    }
  }

  /** Waits for the work running now; for tests. */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  private async run(job: JobRow): Promise<void> {
    try {
      const outcome = await runJob(this.ctx, job);
      await this.ctx.db.query(`update jobs set status = $2, error = null, updated_at = now() where id = $1`, [job.id, outcome]);
    } catch (error) {
      await this.failed(job, error);
    }
  }

  private async failed(job: JobRow, error: unknown): Promise<void> {
    const db = this.ctx.db;
    if (error instanceof BudgetExceededError && job.message_id) {
      // A question does not wait for next month: it says why it got no answer.
      await db.query(`update jobs set status = 'failed', error = $2, updated_at = now() where id = $1`, [job.id, error.message]);
      await answerFailed(this.ctx, job, LIMIT_REACHED);
      return;
    }
    if (error instanceof BudgetExceededError) {
      // SPEC, Cost: at 100% AI work stops; it continues with a higher limit or next month.
      await db.query(
        `update jobs set status = 'waiting_for_budget', run_after = now() + make_interval(secs => $2), updated_at = now() where id = $1`,
        [job.id, BUDGET_RECHECK_MS / 1000],
      );
      if (job.material_id) await this.setMaterial(job, { status: 'waiting_for_budget' });
      return;
    }
    if (error instanceof AiBusyError && job.message_id && (error.retryAfterMs > QUESTION_WAIT_MS || job.attempts + 1 >= MAX_ATTEMPTS)) {
      // Nobody waits an hour for an answer: the question says why, and can be tried again later.
      await db.query(`update jobs set status = 'failed', error = $2, updated_at = now() where id = $1`, [job.id, error.message]);
      await answerFailed(this.ctx, job, PROVIDER_BUSY);
      return;
    }
    if (error instanceof AiBusyError) {
      // A rate limit (a free tier's quota, for example) is not a failure: wait, then continue.
      const minimum = job.message_id ? QUESTION_MIN_WAIT_MS : BUSY_MIN_MS;
      const waitMs = Math.min(BUSY_MAX_MS, Math.max(minimum, error.retryAfterMs));
      this.log.info({ job: job.id, kind: job.kind, waitSeconds: Math.round(waitMs / 1000) }, 'AI provider busy, job waits');
      // Files wait as long as it takes; a question only a few times (see above).
      await db.query(
        `update jobs set status = 'queued', attempts = attempts + $3, run_after = now() + make_interval(secs => $2), updated_at = now() where id = $1`,
        [job.id, waitMs / 1000, job.message_id ? 1 : 0],
      );
      return;
    }
    const attempts = job.attempts + 1;
    const giveUp = permanent(error) || attempts >= MAX_ATTEMPTS;
    this.log.warn({ job: job.id, kind: job.kind, error: (error as Error).name, attempts }, 'job failed');
    if (giveUp) {
      await db.query(`update jobs set status = 'failed', attempts = $2, error = $3, updated_at = now() where id = $1`, [
        job.id,
        attempts,
        (error as Error).message.slice(0, 500),
      ]);
      if (job.material_id) await this.setMaterial(job, { status: 'failed', error: userMessage(error) });
      if (job.message_id) await answerFailed(this.ctx, job, userMessage(error, 'question'));
    } else {
      await db.query(
        `update jobs set status = 'queued', attempts = $2, run_after = now() + make_interval(secs => $3), updated_at = now() where id = $1`,
        [job.id, attempts, 30 * attempts],
      );
    }
  }

  private async setMaterial(job: JobRow, fields: Record<string, unknown>) {
    await serverUpdate(this.ctx.db, 'materials', { id: job.material_id! }, fields);
    this.ctx.notify(job.user_id);
  }
}
