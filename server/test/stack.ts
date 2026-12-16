import { execFileSync } from 'node:child_process';

/** The Docker test stack: its own project name, so it never touches real data. */
export const COMPOSE = [
  'compose',
  '-p',
  'kazuguru-test',
  '--env-file',
  'e2e/test.env',
  '-f',
  'compose.yaml',
  '-f',
  'compose.test.yaml',
];

/** Values from e2e/test.env. Test values only, not secrets. */
export const TEST_ENV = {
  postgresPassword: 'test-password-not-secret',
  sessionSecret: 'test-session-secret-not-secret-0123456789',
  dbPort: 5433,
  serverPort: 3100,
};

export const ADMIN_URL = `postgres://kazuguru:${TEST_ENV.postgresPassword}@127.0.0.1:${TEST_ENV.dbPort}/kazuguru`;

export function docker(args: string[], options: { input?: string; env?: NodeJS.ProcessEnv } = {}): string {
  return execFileSync('docker', [...COMPOSE, ...args], {
    encoding: 'utf8',
    input: options.input,
    env: { ...process.env, ...options.env },
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 600_000,
  });
}
