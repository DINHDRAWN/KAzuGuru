/**
 * Milestone 1, "Done when" (SPEC, Build milestones):
 * With the internet off, the app opens, and a new course with topics survives a restart.
 *
 * The app is installed and logged in once, from a server of its own that forwards the API to the
 * test stack. Then that server is shut down and the browser is offline, so nothing can come from
 * the network. The browser is closed and started again on the same profile: a restart of the app.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { preview, type PreviewServer } from 'vite';
import { createTestAccount, logIn } from './fixtures.ts';

const VIEWPORT = { width: 390, height: 844 };

let server: PreviewServer | null = null;
let context: BrowserContext | null = null;
let profile: string | null = null;

/** Shuts the app's server down, including connections the browser keeps open. */
async function stopServer() {
  if (!server) return;
  (server.httpServer as Server).closeAllConnections();
  await server.close();
  server = null;
}

test.afterEach(async () => {
  await context?.close();
  context = null;
  await stopServer();
  // Windows may still hold a file of the closed browser for a moment; temporary folders are best effort.
  try {
    if (profile) rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // Left for the system to clean up.
  }
  profile = null;
});

async function expectNoNetwork(page: Page) {
  const reached = await page.evaluate(async () => {
    try {
      await fetch(`/not-cached-${Date.now()}.txt`, { cache: 'no-store' });
      return true;
    } catch {
      return false;
    }
  });
  expect(reached, 'the network must be unreachable').toBe(false);
}

test('M1 done when: offline, the app opens and a new course with topics survives a restart', async ({}, testInfo) => {
  // Its own server and port, so parallel runs do not share an origin or its service worker.
  const PORT = 4300 + testInfo.parallelIndex;
  const ORIGIN = `http://localhost:${PORT}`;
  // A short path: on Windows, Chromium's service worker files fail inside deep folders.
  profile = mkdtempSync(join(tmpdir(), 'kazuguru-profile-'));
  const account = await createTestAccount();

  // 1. Online once: open the app, which installs it on the device, and log in.
  server = await preview({
    root: 'app',
    configFile: 'app/vite.config.ts',
    logLevel: 'silent',
    preview: { port: PORT, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3100' } },
  });
  context = await chromium.launchPersistentContext(profile, { viewport: VIEWPORT });
  let page = context.pages()[0] ?? (await context.newPage());
  await logIn(page, account, ORIGIN);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state ?? 'none'), {
      message: 'the service worker installs the app and takes control',
    })
    .toBe('activated');

  // 2. Internet off: the server is gone and the browser is offline.
  await stopServer();
  await context.setOffline(true);
  await expectNoNetwork(page);

  // 3. The app opens.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Add your first course' })).toBeVisible();
  // The bundled fonts are there too.
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([document.fonts.load('600 16px "Spline Sans Mono"'), document.fonts.load('800 34px "Schibsted Grotesk"')]);
      return document.fonts.check('800 34px "Schibsted Grotesk"') && document.fonts.check('600 16px "Spline Sans Mono"');
    }),
  ).toBe(true);

  // 4. A new course with topics, created offline.
  await page.getByRole('link', { name: 'Add course' }).click();
  await page.getByLabel('Name').fill('Ethics in computer science');
  await page.getByLabel('Exam date, optional').fill('2027-02-02');
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name: 'Ethics in computer science', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Add topics' }).click();
  for (const topic of ['Autonomy', 'Fairness and bias', 'Privacy']) {
    await page.getByLabel('New topic').fill(topic);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Move Privacy up' }).click();
  const expected = ['Autonomy', 'Privacy', 'Fairness and bias'];
  await expect(page.getByRole('list', { name: /Topics of/ }).getByRole('listitem')).toHaveText(expected);
  const topicsUrl = page.url();

  // 5. Restart: close the browser completely and start it again, still offline.
  await context.close();
  context = await chromium.launchPersistentContext(profile, { viewport: VIEWPORT, offline: true });
  page = context.pages()[0] ?? (await context.newPage());
  await page.goto(ORIGIN);
  await expectNoNetwork(page);

  // 6. The course and its topics are still there, in the same order.
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Courses' }).click();
  const row = page.getByRole('link', { name: /Ethics in computer science/ });
  await expect(row).toContainText('3 topics');
  await expect(row).toContainText('Exam on 2 Feb 2027');
  await row.click();
  await page.getByRole('link', { name: 'Edit topics' }).click();
  await expect(page.getByRole('list', { name: /Topics of/ }).getByRole('listitem')).toHaveText(expected);

  // A direct link opens offline as well.
  await page.goto(topicsUrl);
  await expect(page.getByRole('list', { name: /Topics of/ }).getByRole('listitem')).toHaveText(expected);
});
