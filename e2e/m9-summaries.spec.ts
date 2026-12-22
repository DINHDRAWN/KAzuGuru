/** Milestone 9: summaries in Ask (S1–S6), with the fake AI on the Docker test stack. */
import { courseWithFiles, openAsk } from './ask-helpers.ts';
import { expect, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';
import { deckPages } from './summary-deck.ts';

const DECK = 'Slides 2.pdf';

test('a summary of all terms: a card in Ask, its own page with sources, saved and readable offline (S1–S5)', async ({ page, context }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithFiles(page, 'Language models', [{ name: DECK, buffer: makePdf(deckPages(30)) }]);
  await page.goto(`/courses/${courseId}`);
  await openAsk(page);

  // S1: the idea to start asks for a summary; the question gets a summary instead of an answer.
  await page.getByRole('button', { name: `All terms and definitions in ${DECK}` }).click();
  const card = page.getByRole('region', { name: 'Terms and definitions' });
  await expect(card.getByRole('link', { name: /Terms and definitions/ })).toContainText(`${DECK} · 30 terms, each with its source`, { timeout: 60_000 });

  // S5: its own page, sections in the order of the slides, a source number for every entry.
  await card.getByRole('link', { name: /Terms and definitions/ }).click();
  await expect(page.getByRole('heading', { name: 'Terms and definitions', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Tokenization', 'Model input', 'Attention']);
  await expect(page.locator('.summary-term')).toHaveCount(30);
  await expect(page.locator('.summary-term').first()).toHaveText('Term 1');
  await expect(page.locator('.summary-term').last()).toHaveText('Term 30');

  // A source number opens its page with the quote highlighted (S3, A3).
  await page.getByRole('link', { name: 'Source 30', exact: true }).click();
  await expect(page.getByText('Page 30, source 30 of 30')).toBeVisible();
  await expect(page.locator('mark')).toHaveText('Term 30 is the idea explained on slide 30 of this deck.');
  await page.getByRole('link', { name: 'Back to the summary' }).first().click();
  await expect(page.getByRole('heading', { name: 'Terms and definitions', level: 1 })).toBeVisible();

  // Saved by itself, listed with the saved answers, and readable offline (S5).
  const summary = (await query<{ saved: boolean }>(`select saved from summaries where course_id = $1`, [courseId]))[0]!;
  expect(summary.saved).toBe(true);
  await page.goto(`/courses/${courseId}/saved`);
  await expect(page.getByRole('heading', { name: 'Saved answers', level: 1 })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('link', { name: /Terms and definitions/ }).click();
  await expect(page.locator('.summary-term')).toHaveCount(30);
  await page.getByRole('link', { name: 'Source 1', exact: true }).click();
  await expect(page.locator('mark')).toHaveText('Term 1 is the idea explained on slide 1 of this deck.');
  await context.setOffline(false);
});

test('a summary shows which pages it reads, can be stopped and continued (S2)', async ({ page }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithFiles(page, 'Language models', [{ name: DECK, buffer: makePdf(deckPages(30, 'SLOWBATCH')) }]);
  await page.goto(`/courses/${courseId}`);
  await openAsk(page);
  await page.getByRole('button', { name: `All terms and definitions in ${DECK}` }).click();

  const card = page.getByRole('region', { name: 'Terms and definitions' });
  await expect(card.getByRole('status')).toHaveText(/Reading pages \d+–\d+ of 30/, { timeout: 30_000 });
  await expect(card.getByText('You can close the app. Your server keeps working.')).toBeVisible();
  await expect(card.getByRole('progressbar', { name: 'Pages read' })).toBeVisible();
  await card.getByRole('button', { name: 'Stop' }).click();

  // The finished part is kept.
  await expect(card.getByText(/Stopped after \d+ of 30 pages\. The finished part is kept\./)).toBeVisible({ timeout: 30_000 });
  // The batch being read is finished first, then the server stops.
  const state = async () => (await query<{ pages_read: number; status: string }>(`select pages_read, status from summaries where course_id = $1`, [courseId]))[0]!;
  await expect.poll(async () => (await state()).status, { timeout: 30_000 }).toBe('stopped');
  const stopped = await state();
  expect(stopped.pages_read).toBeGreaterThan(0);
  expect(stopped.pages_read).toBeLessThan(30);

  await card.getByRole('button', { name: 'Continue' }).click();
  await expect(card.getByRole('link', { name: /Terms and definitions/ })).toContainText('30 terms, each with its source', { timeout: 60_000 });
  const done = (await query<{ pages_read: number; status: string }>(`select pages_read, status from summaries where course_id = $1`, [courseId]))[0]!;
  expect(done).toEqual({ pages_read: 30, status: 'ready' });
});

test('a batch that fails twice: the summary names the missing pages and offers to read them again (S6)', async ({ page }) => {
  test.setTimeout(180_000);
  const pages = deckPages(16);
  pages[11] = { lines: [...(pages[11] as { lines: string[] }).lines, 'FAILBATCH'] };
  const courseId = await courseWithFiles(page, 'Language models', [{ name: DECK, buffer: makePdf(pages) }]);
  await page.goto(`/courses/${courseId}`);
  await openAsk(page);
  await page.getByRole('button', { name: `All terms and definitions in ${DECK}` }).click();
  const card = page.getByRole('region', { name: 'Terms and definitions' });
  await expect(card.getByText(`These pages could not be read, so the summary has nothing from them: ${DECK}, pages 9–16.`)).toBeVisible({
    timeout: 60_000,
  });
  await expect(card.getByRole('link', { name: /Terms and definitions/ })).toContainText('8 terms');
  await expect(card.getByRole('button', { name: 'Read these pages again' })).toBeVisible();
});
