import type { Page } from '@playwright/test';
import { findQuote } from '@kazuguru/shared';
import { expect } from './fixtures.ts';

/** A course with the given PDFs, processed and ready to be asked about. */
export async function courseWithFiles(page: Page, name: string, files: { name: string; buffer: Buffer }[]): Promise<string> {
  await page.goto('/courses/new');
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  const courseId = new URL(page.url()).pathname.split('/')[2]!;
  await page.goto(`/courses/${courseId}/material/new`);
  await page.locator('input[type="file"]').setInputFiles(files.map((f) => ({ name: f.name, mimeType: 'application/pdf', buffer: f.buffer })));
  await page.getByRole('button', { name: 'Add to course' }).click();
  const list = page.getByRole('list', { name: 'Files' });
  for (const file of files) {
    await expect(list.getByRole('listitem').filter({ hasText: file.name })).toContainText(/Script, whole course, \d+ pages?/, { timeout: 120_000 });
  }
  return courseId;
}

/** A9: the Ask bar at the bottom of the course opens the Ask panel. */
export async function openAsk(page: Page) {
  await page.getByRole('link', { name: 'Ask about this course' }).click();
  await expect(page.getByRole('dialog', { name: 'Ask' })).toBeVisible();
}

/** Ticks or unticks files in "Answer from these files", behind the "n of m files" button. */
export async function chooseFiles(page: Page, files: string[]) {
  await page.getByRole('button', { name: /^\d+ of \d+ files$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Answer from these files' });
  for (const file of files) await dialog.getByRole('button', { name: file }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
}

export async function askInApp(page: Page, question: string) {
  await page.getByLabel('Your question').fill(question);
  await page.getByRole('button', { name: 'Send question' }).click();
  await expect(page.getByLabel('Your question')).toHaveValue('');
}

export const turn = (page: Page, index: number) => page.locator('.ask-turn').nth(index);

/** The sources an answer shows: file, page and quote of each. */
export async function shownSources(page: Page, index: number) {
  const sources = turn(page, index).getByRole('region', { name: 'Sources for this answer' });
  await expect(sources).toBeVisible({ timeout: 30_000 });
  const rows = await sources.getByRole('listitem').all();
  return Promise.all(
    rows.map(async (row) => {
      const place = (await row.locator('.source-place').textContent()) ?? '';
      const quote = ((await row.locator('.source-quote').textContent()) ?? '').replace(/^“|”$/g, '');
      const match = /^(.*), page (\d+)$/.exec(place);
      return { file: match?.[1] ?? place, page: Number(match?.[2] ?? 0), quote };
    }),
  );
}

/** A quote is correct if it is word for word on the page it names (A4). */
export function quoteIsOn(pageText: string, quote: string): boolean {
  return findQuote(pageText, quote) !== null;
}
