/**
 * Milestone 8: the store app's way of talking to the server, in the browser. The app is built in
 * app mode (VITE_APP_MODE=app) and served from its own origin, like the Android app, which runs
 * from https://localhost: it asks for the server address, logs in with a token instead of a
 * cookie, and calls the test stack across origins. (The checks on a real phone are by hand.)
 */
import { spawn, execSync, type ChildProcess } from 'node:child_process';
import { test as base, type Page } from '@playwright/test';
import { createTestAccount, expect, logIn, query } from './fixtures.ts';
import { makePdf } from './pdf.ts';

const APP = 'http://localhost:4176';
const SERVER = 'http://localhost:3100';
let preview: ChildProcess | null = null;

const test = base;
test.describe.configure({ mode: 'serial' });

// Built in e2e/global-setup.ts (app/dist-app).
test.beforeAll(async () => {
  test.setTimeout(60_000);
  preview = spawn('npx', ['vite', 'preview', '--outDir', 'dist-app', '--port', '4176', '--strictPort'], { cwd: 'app', shell: true, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(APP)).ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('The app-mode preview did not start.');
});

test.afterAll(() => {
  if (preview?.pid) {
    try {
      execSync(process.platform === 'win32' ? `taskkill /pid ${preview.pid} /t /f` : `kill ${preview.pid}`, { stdio: 'ignore' });
    } catch {
      // Already gone.
    }
  }
});

async function appLogIn(page: Page, account: { login: string; password: string }) {
  await page.goto(APP);
  await page.getByLabel('Server').fill('http://192.168.1.10:3000');
  await page.getByLabel('Login', { exact: true }).fill(account.login);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  // Plain HTTP is accepted only for this device itself (here, the test stack).
  await expect(page.getByText(/Enter the address of your KAzuGuru server/)).toBeVisible();
  await page.getByLabel('Server').fill(SERVER);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
}

test('the app logs in with a token, syncs across origins and gets changes at once', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const account = await createTestAccount();
  await appLogIn(page, account);
  // A token, and no cookie.
  expect(await page.evaluate(() => localStorage.getItem('kazuguru-token'))).toMatch(/^[\w-]{40,}$/);
  expect(await page.context().cookies(SERVER)).toHaveLength(0);

  // A course made in the app reaches the server.
  await page.goto(`${APP}/courses/new`);
  await page.getByLabel('Name').fill('From the app');
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect
    .poll(async () => (await query<{ name: string }>('select name from courses where user_id = $1', [account.id])).map((c) => c.name), { timeout: 20_000 })
    .toEqual(['From the app']);
  const courseId = new URL(page.url()).pathname.split('/')[2]!;

  // Renamed on another device (the web app): the app gets it at once, through the event stream.
  const laptop = await browser.newContext({ baseURL: SERVER });
  const web = await laptop.newPage();
  await logIn(web, account);
  await web.goto(`/courses/${courseId}/edit`);
  await web.getByLabel('Name').fill('Renamed on the laptop');
  await web.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Renamed on the laptop', level: 1 })).toBeVisible({ timeout: 20_000 });
  await laptop.close();

  // A file uploaded from the app; its page image is loaded with the token.
  await page.goto(`${APP}/courses/${courseId}/material/new`);
  const pdf = makePdf([{ lines: ['Chapter 1', '', 'A page with enough text to be read from its text, not from its image, by the server.'] }]);
  await page.locator('input[type="file"]').setInputFiles({ name: 'Script.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.getByRole('button', { name: 'Add to course' }).click();
  const row = page.getByRole('list', { name: 'Files' }).getByRole('listitem').filter({ hasText: 'Script.pdf' });
  await expect(row).toContainText('1 page', { timeout: 60_000 });
  await row.getByRole('link', { name: 'Open Script.pdf' }).click();
  const image = page.getByRole('img', { name: /^Page 1/ });
  await expect(image).toHaveAttribute('src', /^blob:/, { timeout: 20_000 });
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
});

test('a wrong server address says so', async ({ page }) => {
  await page.goto(APP);
  await page.getByLabel('Server').fill('https://not-a-kazuguru-server.invalid');
  await page.getByLabel('Login', { exact: true }).fill('someone');
  await page.getByLabel('Password', { exact: true }).fill('something long');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('The server cannot be reached.', { exact: false })).toBeVisible({ timeout: 30_000 });
});
