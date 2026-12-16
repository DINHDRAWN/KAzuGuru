/**
 * Milestone 3, "Done when" (SPEC, Build milestones):
 * a 100-page PDF is processed, an interrupted upload resumes, and AI calls stop at the limit.
 *
 * On the Docker test stack: Poppler reads the PDFs, the fake AI (AI_PROVIDER=fake) answers at
 * fixed fake prices without the network. Each test has its own account and monthly limit.
 */
import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import { docker } from '../server/test/stack.ts';
import { expect, query, test } from './fixtures.ts';
import { courseScript, makePdf } from './pdf.ts';

const TOPICS = ['Routing', 'Switching', 'Security'];

async function courseWithTopics(page: Page) {
  await page.goto('/courses/new');
  await page.getByLabel('Name').fill('Networks');
  await page.getByRole('button', { name: 'Add course' }).click();
  await page.getByRole('link', { name: 'Add topics' }).click();
  for (const topic of TOPICS) {
    await page.getByLabel('New topic').fill(topic);
    await page.getByLabel('New topic').press('Enter');
    await expect(page.getByRole('button', { name: `Delete ${topic}` })).toBeVisible();
  }
}

async function addFile(page: Page, name: string, buffer: Buffer) {
  await page.getByRole('link', { name: 'Next: add material' }).click();
  await expect(page.getByRole('heading', { name: 'Add material', level: 1 })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: 'application/pdf', buffer });
  await expect(page.getByRole('list', { name: 'Chosen files' })).toContainText('Ready to add');
  await page.getByRole('button', { name: 'Add to course' }).click();
  await expect(page.getByRole('button', { name: 'Material', pressed: true })).toBeVisible();
}

const fileRow = (page: Page, name: string) => page.getByRole('list', { name: 'Files' }).getByRole('listitem').filter({ hasText: name });

async function materialOf(accountId: string, name: string) {
  const rows = await query<{ id: string; status: string; page_count: number }>(
    'select id, status, page_count from materials where user_id = $1 and name = $2',
    [accountId, name],
  );
  return rows[0]!;
}

async function spentEur(accountId: string) {
  const rows = await query<{ total: number }>('select coalesce(sum(cost), 0)::float8 as total from ai_usage where user_id = $1', [accountId]);
  return rows[0]!.total;
}

test('M3 done when: a 100-page PDF is processed', async ({ page, account }) => {
  test.setTimeout(180_000);
  await courseWithTopics(page);
  await addFile(page, 'Script.pdf', makePdf(courseScript(100, TOPICS)));

  const row = fileRow(page, 'Script.pdf');
  await expect(row).toContainText('Script, whole course, 100 pages', { timeout: 120_000 });

  const material = await materialOf(account.id, 'Script.pdf');
  const pages = await query<{ page_number: number; text: string; read_by_ai: boolean; topic_ids: string[] }>(
    'select page_number, text, read_by_ai, topic_ids from pages where material_id = $1 order by page_number',
    [material.id],
  );
  expect(pages).toHaveLength(100);
  const topics = await query<{ id: string; name: string }>('select id, name from topics where user_id = $1', [account.id]);
  const idOf = Object.fromEntries(topics.map((t) => [t.name, t.id]));
  for (const p of pages) {
    if (p.page_number % 20 === 0) {
      // A drawing without text: read from its image by the AI.
      expect(p.read_by_ai, `page ${p.page_number}`).toBe(true);
      expect(p.text).toBe('Text read by the AI from the page image.');
    } else {
      const topic = TOPICS[p.page_number % TOPICS.length]!;
      expect(p.text, `page ${p.page_number}`).toContain(`Chapter ${p.page_number}: ${topic}`);
      // Only the user's own topics, and the one the page is about.
      expect(p.topic_ids, `page ${p.page_number}`).toEqual([idOf[topic]]);
    }
  }

  // C5: the source page inside the app, page by page.
  await row.getByRole('link', { name: 'Open Script.pdf' }).click();
  await expect(page.getByText('1 of 100')).toBeVisible();
  const image = page.getByRole('img', { name: /^Page 1/ });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(500);
  await page.getByRole('link', { name: 'Next page' }).click();
  await expect(page.getByText('2 of 100')).toBeVisible();
  await page.goto(page.url().replace(/pages\/2$/, 'pages/57'));
  await expect(page.getByText('57 of 100')).toBeVisible();
  await expect(page.getByRole('img', { name: /Chapter 57: Routing/ })).toBeVisible();
  await page.getByRole('link', { name: 'Previous page' }).click();
  await expect(page.getByText('56 of 100')).toBeVisible();
});

test('M3 done when: an interrupted upload resumes', async ({ page, account }) => {
  test.setTimeout(180_000);
  const file = makePdf(courseScript(3, TOPICS), { padBytes: 7 * 1024 * 1024 });
  let arrived = 0;
  let pieces = 0;
  // The connection drops once in the middle of the upload.
  await page.route('**/api/uploads/*', async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    pieces++;
    if (pieces === 3) return route.abort('internetdisconnected');
    // A slow connection, so the app can be closed while the upload runs.
    await new Promise((resolve) => setTimeout(resolve, 300));
    arrived += route.request().postDataBuffer()?.length ?? 0;
    return route.continue();
  });

  await courseWithTopics(page);
  await addFile(page, 'Big.pdf', file);
  const row = fileRow(page, 'Big.pdf');

  // The app is closed in the middle of the upload, and opened again.
  await expect.poll(async () => (await query<{ received: number }>(
    'select received::float8 as received from materials where user_id = $1 and name = $2',
    [account.id, 'Big.pdf'],
  ))[0]?.received ?? 0, { timeout: 60_000 }).toBeGreaterThanOrEqual(4 * 1024 * 1024);
  await page.reload();
  const atReload = (await materialOf(account.id, 'Big.pdf')).status;
  expect(atReload, 'the upload was still running when the app was closed').toBe('uploading');
  // The app opens again on the course's material, and the upload continues by itself.
  await expect(page.getByRole('button', { name: 'Material', pressed: true })).toBeVisible();

  await expect(row).toContainText('Script, whole course, 3 pages', { timeout: 120_000 });
  expect(pieces).toBeGreaterThan(3);
  // It continued where it stopped: the server did not get the file over again.
  expect(arrived).toBeLessThan(file.length * 1.5);
  const material = await materialOf(account.id, 'Big.pdf');
  const stored = docker(['exec', '-T', 'server', 'sha256sum', `/data/files/${account.id}/${material.id}/original.pdf`]).split(' ')[0];
  expect(stored).toBe(createHash('sha256').update(file).digest('hex'));
});

test('M3 done when: AI calls stop at the limit', async ({ page, context, account }) => {
  test.setTimeout(180_000);
  // A small monthly limit, set on the AI spending screen.
  await page.goto('/settings');
  await page.getByRole('link', { name: /AI spending/ }).click();
  await page.getByLabel('Monthly limit in euros').fill('0.03');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.', { exact: false })).toBeVisible();
  await expect.poll(async () => (await query<{ ai_limit_eur: number }>('select ai_limit_eur from accounts where id = $1', [account.id]))[0]!.ai_limit_eur).toBe(0.03);

  await courseWithTopics(page);
  await addFile(page, 'Script.pdf', makePdf(courseScript(100, TOPICS)));
  const row = fileRow(page, 'Script.pdf');

  // SPEC, Cost: the estimate comes first, because the job does not fit into what is left.
  await expect(row).toContainText(/About €\d+\.\d\d to read and match 100 pages/, { timeout: 120_000 });
  expect(await spentEur(account.id)).toBe(0);
  await row.getByRole('button', { name: 'Start' }).click();

  // It stops at the limit.
  await expect(row).toContainText('Waiting: the monthly AI limit is reached', { timeout: 120_000 });
  const spent = await spentEur(account.id);
  expect(spent).toBeGreaterThan(0);
  expect(spent).toBeLessThanOrEqual(0.03);
  const calls = (await query<{ n: number }>('select count(*)::int as n from ai_usage where user_id = $1', [account.id]))[0]!.n;
  await page.waitForTimeout(3000);
  expect((await query<{ n: number }>('select count(*)::int as n from ai_usage where user_id = $1', [account.id]))[0]!.n).toBe(calls);

  await row.getByRole('link', { name: 'AI spending' }).click();
  await expect(page.getByText('AI work is paused', { exact: false })).toBeVisible();

  // Everything offline keeps working.
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Back to settings' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Courses' }).click();
  await page.getByRole('link', { name: /Networks/ }).click();
  await page.getByRole('button', { name: 'Topics' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Routing' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Material' }).click();
  await fileRow(page, 'Script.pdf').getByRole('link', { name: 'Open Script.pdf' }).click();
  await expect(page.getByText('1 of 100')).toBeVisible();
  await context.setOffline(false);

  // A higher limit lets the work continue.
  await page.goto('/settings/ai-spending');
  await page.getByLabel('Monthly limit in euros').fill('10');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved.', { exact: false })).toBeVisible();
  await expect
    .poll(async () => (await query<{ ai_limit_eur: number }>('select ai_limit_eur from accounts where id = $1', [account.id]))[0]!.ai_limit_eur)
    .toBe(10);
  await page.goto('/courses');
  await page.getByRole('link', { name: /Networks/ }).click();
  await page.getByRole('button', { name: 'Material' }).click();
  await expect(fileRow(page, 'Script.pdf')).toContainText('Script, whole course, 100 pages', { timeout: 120_000 });
});
