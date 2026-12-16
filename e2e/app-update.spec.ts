/**
 * The installed app switches to a new version by itself, without losing what the user is typing.
 *
 * Each test serves a copy of the build. A "new version" is published the way a rebuild changes
 * it: index.html changes, and the service worker lists the new revision of it.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { preview, type PreviewServer } from 'vite';
import { createTestAccount, logIn } from './fixtures.ts';

const DIST = join('app', 'dist');
let server: PreviewServer | null = null;
let dir: string | null = null;

test.afterEach(async () => {
  if (server) {
    (server.httpServer as Server).closeAllConnections();
    await server.close();
  }
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = null;
});

function publish(version: string) {
  const html = readFileSync(join(DIST, 'index.html'), 'utf8').replace(
    '<head>',
    `<head><meta name="kazuguru-build" content="${version}">`,
  );
  const sw = readFileSync(join(DIST, 'sw.js'), 'utf8').replace(
    /(url:"index\.html",revision:")[^"]*"/,
    `$1build-${version}"`,
  );
  expect(sw).toContain(`build-${version}`);
  writeFileSync(join(dir!, 'index.html'), html);
  writeFileSync(join(dir!, 'sw.js'), sw);
}

async function start(page: Page, port: number) {
  dir = mkdtempSync(join(tmpdir(), 'kazuguru-dist-'));
  cpSync(DIST, dir, { recursive: true });
  publish('1');
  server = await preview({
    root: 'app',
    configFile: 'app/vite.config.ts',
    logLevel: 'silent',
    build: { outDir: dir },
    preview: { port, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3100' } },
  });
  await logIn(page, await createTestAccount(), `http://localhost:${port}/`);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state ?? 'none')).toBe('activated');
  await expect(build(page)).toHaveAttribute('content', '1');
}

/** The version the page was loaded from. A locator, so it keeps working across the reload. */
const build = (page: Page) => page.locator('meta[name="kazuguru-build"]');

test('a new version is used as soon as the app is opened again', async ({ page }, testInfo) => {
  await start(page, 4400 + testInfo.parallelIndex);
  publish('2');
  await page.reload();
  await expect(build(page)).toHaveAttribute('content', '2', { timeout: 10_000 });
});

test('while the app is in use, a new version waits for the next screen change', async ({ page }, testInfo) => {
  await start(page, 4410 + testInfo.parallelIndex);
  await page.getByRole('link', { name: 'Add course' }).click();
  await page.getByLabel('Name').fill('Half typed');

  publish('2');
  // The app looks for a new version when it comes back to the foreground.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect
    .poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting), {
      timeout: 10_000,
    })
    .toBe(true);

  // Nothing is lost while typing: the page stays as it is.
  await page.waitForTimeout(1_000);
  await expect(page.getByLabel('Name')).toHaveValue('Half typed');
  await expect(build(page)).toHaveAttribute('content', '1');

  // The next change of screen brings the new version, on the screen the user went to.
  await page.getByRole('link', { name: 'Back to courses' }).click();
  await expect(build(page)).toHaveAttribute('content', '2', { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible();
});
