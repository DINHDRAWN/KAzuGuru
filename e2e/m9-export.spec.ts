/** Milestone 9: exporting answers (X1, X2, X4, X5) in flight mode, with the fake AI. */
import { readFile } from 'node:fs/promises';
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { askInApp, courseWithFiles, openAsk, shownSources, turn } from './ask-helpers.ts';
import { expect, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';
import { deckPages } from './summary-deck.ts';

const QUESTION = 'Is the median robust against outliers, unlike the mean?';
const QUOTE = 'Unlike the mean, the median is robust against outliers.';

test('an answer is exported as PDF, Markdown and text on the device, also in flight mode (X1, X2, X4, X5)', async ({ page, context }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await page.goto(`/courses/${courseId}`);
  await openAsk(page);
  await askInApp(page, QUESTION);
  await shownSources(page, 0);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  // X5: no request reaches the server while exporting, and the device is offline.
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url());
  });
  await context.setOffline(true);
  const sheet = page.getByRole('dialog', { name: 'Export' });

  // X4: copy as text, with the sources as notes at the end.
  await turn(page, 0).getByRole('button', { name: 'Export answer' }).click();
  await expect(sheet.getByText('This answer, with its sources')).toBeVisible();
  await expect(sheet.getByRole('button', { name: /Flashcards/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: /Copy text/ }).click();
  await expect(sheet.getByRole('status')).toHaveText('Copied. Paste it anywhere.');
  // Windows hands out the clipboard with CRLF line ends.
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  expect(copied).toContain(QUESTION);
  expect(copied).toContain('Statistics · Statistics script.pdf ·');
  expect(copied).toMatch(/robust against outliers \[1\]/);
  expect(copied).toContain(`Sources\n\n[1] ${ASK_FILE}, page 3: “${QUOTE}”`);
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();

  // X2: Markdown, saved as a file.
  await turn(page, 0).getByRole('button', { name: 'Export answer' }).click();
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: /Markdown/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Is the median robust against outliers unlike the mean.md');
  const markdown = await readFile((await file.path())!, 'utf8');
  expect(markdown).toContain(`# ${QUESTION}`);
  expect(markdown).toMatch(/robust against outliers \\\[1\\\]/);
  expect(markdown).toContain(`## Sources\n\n1\\. ${ASK_FILE}, page 3: “${QUOTE}”`);
  await expect(sheet).toBeHidden();

  // X1: PDF through the print dialog; the print style sheet shows only the export, on white.
  await page.evaluate(() => {
    (window as unknown as { printed: string[] }).printed = [];
    window.print = () => (window as unknown as { printed: string[] }).printed.push(document.title);
  });
  await turn(page, 0).getByRole('button', { name: 'Export answer' }).click();
  await sheet.getByRole('button', { name: /PDF/ }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: string[] }).printed)).toEqual([QUESTION]);
  await page.emulateMedia({ media: 'print' });
  const printed = page.locator('.print-doc');
  await expect(printed).toBeVisible();
  await expect(page.locator('#root')).toBeHidden();
  await expect(printed.getByRole('heading', { name: QUESTION, level: 1 })).toBeVisible();
  await expect(printed.locator('sup')).toHaveText(['1']);
  await expect(printed.getByRole('listitem')).toHaveText([`${ASK_FILE}, page 3: “${QUOTE}”`]);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)');
  // A4 and US Letter both work.
  for (const format of ['A4', 'Letter']) {
    const pdf = await page.pdf({ format });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  }
  await page.emulateMedia({ media: 'screen' });

  expect(requests).toEqual([]);
});

test('a summary is exported as PDF, Markdown, flashcards (CSV) and text, also in flight mode (X1–X5)', async ({ page, context }) => {
  test.setTimeout(180_000);
  const deck = 'Slides 2.pdf';
  const courseId = await courseWithFiles(page, 'Language models', [{ name: deck, buffer: makePdf(deckPages(12)) }]);
  await page.goto(`/courses/${courseId}`);
  await openAsk(page);
  await page.getByRole('button', { name: `All terms and definitions in ${deck}` }).click();
  const card = page.getByRole('region', { name: 'Terms and definitions' });
  await card.getByRole('link', { name: /12 terms/ }).click({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Terms and definitions', level: 1 })).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url());
  });
  await context.setOffline(true);
  const sheet = page.getByRole('dialog', { name: 'Export' });

  // X3: flashcards for Anki or Quizlet: term, definition, "file, page"; every field quoted.
  await page.getByRole('button', { name: 'Export summary' }).click();
  await expect(sheet.getByText('Terms and definitions, with sources')).toBeVisible();
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: /Flashcards 12 cards for Anki or Quizlet \(\.csv\)/ }).click();
  const csvFile = await download;
  expect(csvFile.suggestedFilename()).toBe('Terms and definitions flashcards.csv');
  const csv = await readFile((await csvFile.path())!, 'utf8');
  const rows = csv.trimEnd().split('\r\n');
  expect(rows).toHaveLength(12);
  expect(rows[0]).toBe(`"Term 1","Term 1 is the idea explained on slide 1 of this deck.","${deck}, page 1"`);
  expect(rows[11]).toBe(`"Term 12","Term 12 is the idea explained on slide 12 of this deck.","${deck}, page 12"`);

  // X2: Markdown with sections, bold terms and the sources at the end.
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const mdDownload = page.waitForEvent('download');
  await sheet.getByRole('button', { name: /Markdown/ }).click();
  const markdown = await readFile((await (await mdDownload).path())!, 'utf8');
  expect(markdown).toContain('# Terms and definitions\n');
  expect(markdown).toContain('## Tokenization\n\n**Term 1** – Term 1 is the idea explained on slide 1 of this deck. \\[1\\]');
  expect(markdown).toContain('## Model input');
  expect(markdown).toContain(`12\\. ${deck}, page 12: “Term 12 is the idea explained on slide 12 of this deck.”`);

  // X4: plain text.
  await page.getByRole('button', { name: 'Export summary' }).click();
  await sheet.getByRole('button', { name: /Copy text/ }).click();
  await expect(sheet.getByRole('status')).toHaveText('Copied. Paste it anywhere.');
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  expect(copied).toContain('Tokenization\n\nTerm 1 – Term 1 is the idea explained on slide 1 of this deck. [1]');
  expect(copied).toContain(`[12] ${deck}, page 12: “Term 12 is the idea explained on slide 12 of this deck.”`);
  await sheet.getByRole('button', { name: 'Cancel' }).click();

  // X1: the printed page: sections, bold terms, raised numbers, the sources.
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole('button', { name: 'Export summary' }).click();
  await sheet.getByRole('button', { name: /PDF/ }).click();
  await page.emulateMedia({ media: 'print' });
  const printed = page.locator('.print-doc');
  await expect(printed.getByRole('heading', { level: 2 })).toHaveText(['Tokenization', 'Model input', 'Sources']);
  await expect(printed.locator('b')).toHaveCount(12);
  await expect(printed.locator('sup')).toHaveCount(12);
  await expect(printed.getByRole('listitem')).toHaveCount(12);
  const pdf = await page.pdf({ format: 'A4' });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await page.emulateMedia({ media: 'screen' });

  expect(requests).toEqual([]);
});
