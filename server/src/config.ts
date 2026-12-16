/** Settings from the environment (`.env` on the mini PC). Nothing secret is ever logged. */
export interface Config {
  port: number;
  host: string;
  databaseUrl: string;
  /** Used to store session tokens only as keyed hashes. */
  sessionSecret: string;
  /** Where the built app is served from. */
  appDist: string;
  /** Uploaded files (from milestone 3); included in every backup. */
  filesDir: string;
  backupRepository: string | null;
  backupPassword: string | null;
  /** Hour of the nightly backup, in the server's time zone (TZ). */
  backupHour: number;
  ai: AiConfig;
}

export interface AiConfig {
  /** "anthropic", or "fake" for tests only (never calls the network). */
  provider: 'anthropic' | 'fake';
  /** Empty: the AI is not set up yet; files are still split into pages. */
  apiKey: string | null;
  /** A cheaper model for reading and matching pages, a stronger one for exercises and grading. */
  modelLabels: string;
  modelMain: string;
  /** Default monthly limit in euros; the user changes it on the AI spending screen. */
  monthlyLimitEur: number;
  /** Euros per US dollar for costs. 1 counts dollars as euros, which overstates the cost a little. */
  usdToEur: number;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing setting ${name}. See .env.example.`);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const sessionSecret = required(env, 'SESSION_SECRET');
  if (sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters long.');
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? '127.0.0.1',
    databaseUrl: required(env, 'DATABASE_URL'),
    sessionSecret,
    appDist: env.APP_DIST ?? new URL('../../app/dist', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    filesDir: env.FILES_DIR ?? '/data/files',
    backupRepository: env.BACKUP_REPOSITORY || null,
    backupPassword: env.BACKUP_PASSWORD || null,
    backupHour: Number(env.BACKUP_HOUR ?? 3),
    ai: {
      provider: env.AI_PROVIDER === 'fake' ? 'fake' : 'anthropic',
      apiKey: env.AI_API_KEY || null,
      modelLabels: env.AI_MODEL_LABELS || 'claude-haiku-5-5',
      modelMain: env.AI_MODEL_MAIN || 'claude-opus-5-5',
      monthlyLimitEur: Number(env.AI_MONTHLY_LIMIT_EUR || 10),
      usdToEur: Number(env.AI_USD_TO_EUR || 1),
    },
  };
}
