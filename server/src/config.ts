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
  /**
   * Origins of the store apps (milestone 8), which call the server from inside the app. Only these
   * may call it across origins; they log in with a token, not a cookie.
   */
  appOrigins: string[];
}

export interface AiConfig {
  /** "anthropic" (Claude API), "gemini" (Gemini API), or "fake" for tests only (never calls the network). */
  provider: AiProviderName;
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

export const AI_PROVIDERS = ['anthropic', 'gemini', 'fake'] as const;
export type AiProviderName = (typeof AI_PROVIDERS)[number];

/** Models used when AI_MODEL_LABELS or AI_MODEL_MAIN is empty. */
export const DEFAULT_MODELS: Record<AiProviderName, { labels: string; main: string }> = {
  anthropic: { labels: 'claude-haiku-5-5', main: 'claude-opus-5-5' },
  gemini: { labels: 'gemini-3.5-flash-lite', main: 'gemini-3.8-flash' },
  fake: { labels: 'fake', main: 'fake' },
};

function aiProvider(value: string | undefined): AiProviderName {
  const name = value || 'anthropic';
  if (!(AI_PROVIDERS as readonly string[]).includes(name)) {
    throw new Error(`AI_PROVIDER must be one of ${AI_PROVIDERS.join(', ')}. See .env.example.`);
  }
  return name as AiProviderName;
}

/** Model ids of a provider start like this; a model of the other provider is a setup mistake. */
const MODEL_PREFIX: Partial<Record<AiProviderName, string>> = { anthropic: 'claude-', gemini: 'gemini-' };

function aiModel(provider: AiProviderName, value: string | undefined, role: 'labels' | 'main'): string {
  const model = value || DEFAULT_MODELS[provider][role];
  const prefix = MODEL_PREFIX[provider];
  if (prefix && !model.startsWith(prefix)) {
    throw new Error(`AI model ${model} is not a ${provider} model. Change AI_MODEL_${role === 'labels' ? 'LABELS' : 'MAIN'} or leave it empty.`);
  }
  return model;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing setting ${name}. See .env.example.`);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const sessionSecret = required(env, 'SESSION_SECRET');
  if (sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters long.');
  const provider = aiProvider(env.AI_PROVIDER);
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
    appOrigins: (env.APP_ORIGINS || 'https://localhost,capacitor://localhost')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    ai: {
      provider,
      apiKey: env.AI_API_KEY || null,
      modelLabels: aiModel(provider, env.AI_MODEL_LABELS, 'labels'),
      modelMain: aiModel(provider, env.AI_MODEL_MAIN, 'main'),
      monthlyLimitEur: Number(env.AI_MONTHLY_LIMIT_EUR || 10),
      usdToEur: Number(env.AI_USD_TO_EUR || 1),
    },
  };
}
