/** Milestone 4: Ask (A1–A7) with the fake AI on the Docker test stack. */
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { askInApp, chooseFiles, courseWithFiles, openAsk, shownSources, turn } from './ask-helpers.ts';
import { expect, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

const SHEET = 'Sheet.pdf';
// More than 100 characters, so the page is read from its text, not from its image.
const sheetPdf = () =>
  makePdf([
    {
      lines: [
        'Exercise 1',
        '',
        'Ice cream sales and sunburn both rise in hot weather.',
        'Explain with the script why this does not mean that one causes the other.',
      ],
    },
  ]);

test('answers only from the ticked files, and offers to search all of them (A1, A5)', async ({ page, account }) => {
  test.setTimeout(120_000);
  await courseWithFiles(page, 'Statistics', [
    { name: ASK_FILE, buffer: makePdf(askCoursePages()) },
    { name: SHEET, buffer: sheetPdf() },
  ]);
  await openAsk(page);
  await expect(page.getByRole('button', { name: '2 of 2 files' })).toBeVisible();
  await chooseFiles(page, [SHEET]);
  await expect(page.getByRole('button', { name: '1 of 2 files' })).toBeVisible();

  await askInApp(page, 'Why do ice cream sales and sunburn rise in hot weather?');
  const first = turn(page, 0);
  await expect(first.getByRole('heading', { name: 'Your files do not answer this' })).toBeVisible({ timeout: 30_000 });
  const looked = first.getByRole('region', { name: 'Where it looked' });
  await expect(looked.getByRole('listitem').filter({ hasText: ASK_FILE })).toContainText('searched');
  await expect(looked.getByRole('listitem').filter({ hasText: SHEET })).toContainText('Not ticked');
  const questions = await query<{ material_ids: string[] }>(`select material_ids from messages where user_id = $1 and role = 'user'`, [account.id]);
  expect(questions[0]!.material_ids).toHaveLength(1);

  await first.getByRole('button', { name: 'Search all 2 files' }).click();
  const sources = await shownSources(page, 1);
  expect(sources[0]).toMatchObject({ file: SHEET, page: 1 });
  expect(sources[0]!.quote).toContain('Ice cream sales and sunburn both rise in hot weather.');
  await expect(page.getByRole('button', { name: '2 of 2 files' })).toBeVisible();

  // The files for the next question can be changed in the conversation.
  await page.getByRole('button', { name: '2 of 2 files' }).click();
  const dialog = page.getByRole('dialog', { name: 'Answer from these files' });
  await dialog.getByRole('button', { name: SHEET }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: '1 of 2 files' })).toBeVisible();
});

test('saves answers, which can be read offline with the passage highlighted (A2, A3, A7)', async ({ page, context, account }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await openAsk(page);
  await askInApp(page, 'Is the median robust against outliers, unlike the mean?');
  await shownSources(page, 0);

  // A2: a source number marks its row.
  await turn(page, 0).getByRole('button', { name: 'Source 1' }).click();
  await expect(turn(page, 0).getByRole('button', { name: 'Source 1' })).toHaveAttribute('aria-pressed', 'true');

  await context.setOffline(true);
  await turn(page, 0).getByRole('button', { name: 'Save answer' }).click();
  await expect(turn(page, 0).getByRole('button', { name: 'Saved', pressed: true })).toBeVisible();

  // Offline, a new question explains why it cannot be asked (SPEC, Offline use).
  await expect(async () => {
    await page.getByLabel('Your question').fill('What is a box plot?');
    await page.getByRole('button', { name: 'Send question' }).click();
    await expect(page.getByText(/Asking a new question needs a connection to your server/)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });

  // The saved answer, its sources and the page are on this device.
  // A new visit to the course starts a new conversation, which links to the saved answers.
  await page.getByRole('button', { name: 'Close Ask' }).click();
  await expect(page.getByRole('dialog', { name: 'Ask' })).toBeHidden();
  await page.getByRole('link', { name: 'Back to courses' }).click();
  await expect(page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /^Statistics/ }).click();
  await openAsk(page);
  await page.getByRole('link', { name: 'Saved' }).click();
  await expect(page.getByRole('heading', { name: 'Saved answers', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /Is the median robust against outliers, unlike the mean\?/ }).click();
  await page.getByRole('link', { name: new RegExp(`${ASK_FILE}, page 3`) }).click();
  await expect(page.locator('mark')).toHaveText('Unlike the mean, the median is robust against outliers.');
  await page.getByRole('link', { name: 'Back to the answer' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/courses/${courseId}/answers/`));

  // Back online, the saved answer reaches the server.
  await context.setOffline(false);
  await expect
    .poll(async () => (await query<{ saved: boolean }>(`select saved from messages where user_id = $1 and role = 'assistant'`, [account.id]))[0]?.saved, {
      timeout: 30_000,
    })
    .toBe(true);
});

test('"Ask about this page" asks about its file and always gives the AI that page', async ({ page, account }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [
    { name: ASK_FILE, buffer: makePdf(askCoursePages()) },
    { name: SHEET, buffer: sheetPdf() },
  ]);
  const material = (await query<{ id: string }>('select id from materials where user_id = $1 and name = $2', [account.id, ASK_FILE]))[0]!;
  await page.goto(`/courses/${courseId}/materials/${material.id}/pages/12`);
  await page.getByRole('link', { name: 'Ask about this page' }).click();
  // A9: the same panel, with only the page's file ticked.
  await expect(page.getByRole('dialog', { name: 'Ask' })).toBeVisible();
  await page.getByRole('button', { name: '1 of 2 files' }).click();
  const files = page.getByRole('dialog', { name: 'Answer from these files' });
  await expect(files.getByRole('button', { name: ASK_FILE, pressed: true })).toBeVisible();
  await expect(files.getByRole('button', { name: SHEET, pressed: false })).toBeVisible();
  await files.getByRole('button', { name: 'Done' }).click();

  await askInApp(page, 'What does a z-score tell about an observation?');
  const sources = await shownSources(page, 0);
  expect(sources[0]).toMatchObject({ file: ASK_FILE, page: 12 });
  const page12 = (await query<{ id: string }>('select id from pages where material_id = $1 and page_number = 12', [material.id]))[0]!;
  const asked = (await query<{ page_id: string; material_ids: string[] }>(`select page_id, material_ids from messages where user_id = $1 and role = 'user'`, [account.id]))[0]!;
  expect(asked).toEqual({ page_id: page12.id, material_ids: [material.id] });
});
