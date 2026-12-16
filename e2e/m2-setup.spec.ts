/**
 * G1: on a server without an account, the login screen creates it, once.
 * This test starts a server of its own on a new, empty database, because the shared test stack
 * already has accounts.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ADMIN_URL, TEST_ENV } from '../server/test/stack.ts';
import { expect, query, test } from './fixtures.ts';

let server: ChildProcess | null = null;
let database: string | null = null;

test.afterEach(async () => {
  server?.kill();
  server = null;
  if (database) await query(`drop database if exists ${database} with (force)`);
  database = null;
});

async function startEmptyServer(port: number): Promise<string> {
  database = `setup_${randomUUID().slice(0, 8)}`;
  await query(`create database ${database}`);
  server = spawn(process.execPath, ['server/src/main.ts'], {
    env: {
      ...process.env,
      DATABASE_URL: ADMIN_URL.replace(/\/kazuguru$/, `/${database}`),
      SESSION_SECRET: TEST_ENV.sessionSecret,
      PORT: String(port),
      HOST: '127.0.0.1',
      APP_DIST: resolve('app/dist'),
      LOG_LEVEL: 'warn',
    },
    stdio: 'ignore',
  });
  const origin = `http://localhost:${port}`;
  await expect
    .poll(async () => (await fetch(`${origin}/api/health`).catch(() => null))?.status, { timeout: 20_000 })
    .toBe(200);
  return origin;
}

test('creates the single account on the login screen, and only once (G1)', async ({ browser }, testInfo) => {
  const origin = await startEmptyServer(4500 + testInfo.parallelIndex);
  const first = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 } });
  const page = await first.newPage();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

  await page.getByLabel('Login', { exact: true }).fill('kim');
  await page.getByLabel('Password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('Use at least 8 characters for the password.');

  await page.getByLabel('Password', { exact: true }).fill('my own long password');
  await page.getByLabel('Repeat the password').fill('a different password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText('The two passwords are not the same.');

  await page.getByLabel('Repeat the password').fill('my own long password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByText('Account: kim')).toBeVisible();

  // Another device now sees only "Log in", and logs in with the new account.
  const second = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 } });
  const other = await second.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(other.getByRole('heading', { name: 'Create your account' })).toHaveCount(0);
  await other.getByLabel('Login', { exact: true }).fill('kim');
  await other.getByLabel('Password', { exact: true }).fill('my own long password');
  await other.getByRole('button', { name: 'Log in' }).click();
  await expect(other.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();

  await first.close();
  await second.close();
});
