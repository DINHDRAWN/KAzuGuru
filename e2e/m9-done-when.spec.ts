/**
 * Milestone 9, "Done when" (SPEC, Build milestones): "All terms and definitions" on a 100-page slide
 * deck lists terms from all parts of the deck, and every quote is on its page; a summary can be
 * stopped and resumed; the PDF opens on an iPhone and an Android phone; the CSV imports into Anki;
 * flashcards work in flight mode.
 *
 * Here with the fake AI on the Docker test stack. `npm run check:summary` runs the summary with the
 * real AI; opening the PDF on the phones and importing the CSV into Anki are checked by hand
 * (README, "Milestone 9 by hand").
 */
import { readFile } from 'node:fs/promises';
import { findQuote } from '@kazuguru/shared';
import { courseWithFiles, openAsk } from './ask-helpers.ts';
import { expect, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';
import { deckPages } from './summary-deck.ts';

const DECK = 'Slides 100.pdf';

test('M9 done when: a 100-page deck summarised from all parts with checked quotes, stopped and resumed, exported, practised offline', async ({
  page,
  context,
  account,
}) => {
  test.setTimeout(360_000);
  const courseId = await courseWithFiles(page, 'Language models', [{ name: DECK, buffer: makePdf(deckPages(100, 'SLOWBATCH')) }]);
  await page.goto(`/courses/${courseId}`);
  await openAsk(page);
  await page.getByRole('button', { name: `All terms and definitions in ${DECK}` }).click();
  const card = page.getByRole('region', { name: 'Terms and definitions' });

  // Stopped while it reads, and resumed.
  await expect(card.getByRole('status')).toHaveText(/Reading pages \d+–\d+ of 100/, { timeout: 60_000 });
  await card.getByRole('button', { name: 'Stop' }).click();
  await expect(card.getByText(/Stopped after \d+ of 100 pages/)).toBeVisible();
  const state = async () => (await query<{ status: string; pages_read: number }>(`select status, pages_read from summaries where user_id = $1`, [account.id]))[0]!;
  await expect.poll(async () => (await state()).status, { timeout: 30_000 }).toBe('stopped');
  expect((await state()).pages_read).toBeLessThan(100);
  await card.getByRole('button', { name: 'Continue' }).click();
  await expect(card.getByRole('link', { name: /Terms and definitions/ })).toContainText('100 terms, each with its source', { timeout: 120_000 });

  // Terms from all parts of the deck, and every quote is on its page.
  const summary = (await query<{ sections: { entries: { term: string; sources: number[] }[] }[]; sources: { number: number; page_id: string; quote: string }[] }>(
    `select sections, sources from summaries where user_id = $1`,
    [account.id],
  ))[0]!;
  const pages = new Map(
    (await query<{ id: string; page_number: number; text: string }>(`select id, page_number, text from pages where user_id = $1`, [account.id])).map((p) => [p.id, p]),
  );
  for (const source of summary.sources) expect(findQuote(pages.get(source.page_id)!.text, source.quote), source.quote).not.toBeNull();
  const firstPages = summary.sections.flatMap((s) =>
    s.entries.map((e) => Math.min(...e.sources.map((n) => pages.get(summary.sources.find((x) => x.number === n)!.page_id)!.page_number))),
  );
  for (const [from, to] of [[1, 33], [34, 66], [67, 100]] as const) {
    expect(firstPages.filter((p) => p >= from && p <= to).length, `terms from pages ${from}–${to}`).toBe(to - from + 1);
  }

  // Readable and exported offline; the CSV has one quoted row per term.
  await card.getByRole('link', { name: /Terms and definitions/ }).click();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Export summary' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Export' }).getByRole('button', { name: /Flashcards/ }).click();
  const rows = (await readFile((await (await download).path())!, 'utf8')).trimEnd().split('\r\n');
  expect(rows).toHaveLength(100);
  expect(rows[99]).toBe(`"Term 100","Term 100 is the idea explained on slide 100 of this deck.","${DECK}, page 100"`);
  // The PDF: the print page, A4 and US Letter.
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole('button', { name: 'Export summary' }).click();
  await page.getByRole('dialog', { name: 'Export' }).getByRole('button', { name: /PDF/ }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-doc b')).toHaveCount(100);
  for (const format of ['A4', 'Letter']) expect((await page.pdf({ format })).subarray(0, 5).toString()).toBe('%PDF-');
  await page.emulateMedia({ media: 'screen' });

  // Flashcards in flight mode.
  await page.getByRole('button', { name: 'Practise 100 cards' }).click();
  await expect(page.getByText('1/100', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Turn card' }).click();
  await page.getByRole('button', { name: 'Knew it' }).click();
  await page.getByRole('button', { name: 'Turn card' }).click();
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(page.getByText('3/100', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await expect
    .poll(async () => (await query<{ self_score: number }>(`select self_score from attempts where user_id = $1 order by created_at`, [account.id])).map((a) => a.self_score), {
      timeout: 30_000,
    })
    .toEqual([1, 0]);
});
