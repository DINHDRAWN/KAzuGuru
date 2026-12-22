/**
 * Milestone 4, "Done when" (SPEC, Build milestones): 20 test questions show correct quotes from
 * the right pages; 5 questions that the files do not answer are recognised as such.
 *
 * Here with the fake AI on the Docker test stack, through the app's screens: this checks the way
 * from question to checked sources. `npm run check:ask` asks the same questions to the real AI.
 */
import { ANSWERABLE, ASK_FILE, askCoursePages, askPageText, UNANSWERABLE } from './ask-course.ts';
import { askInApp, courseWithFiles, openAsk, quoteIsOn, shownSources, turn } from './ask-helpers.ts';
import { expect, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

test('M4 done when: 20 questions show correct quotes from the right pages, 5 unanswerable ones are recognised', async ({ page }) => {
  test.setTimeout(300_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await openAsk(page);
  await page.getByRole('button', { name: '1 of 1 files' }).click();
  const files = page.getByRole('dialog', { name: 'Answer from these files' });
  await expect(files.getByRole('button', { name: ASK_FILE, pressed: true })).toBeVisible();
  await files.getByRole('button', { name: 'Done' }).click();

  const questions = [...ANSWERABLE.map((q) => ({ ...q, answerable: true })), ...UNANSWERABLE.map((question) => ({ question, pages: [], answerable: false }))];
  for (const [i, q] of questions.entries()) {
    await askInApp(page, q.question);
    if (!q.answerable) {
      await expect(turn(page, i).getByRole('heading', { name: 'Your files do not answer this' }), q.question).toBeVisible({ timeout: 30_000 });
      await expect(turn(page, i).getByRole('region', { name: 'Sources for this answer' })).toHaveCount(0);
      continue;
    }
    const sources = await shownSources(page, i);
    expect(sources.length, q.question).toBeGreaterThan(0);
    // The right page is among the sources, and every quote is word for word on its page.
    expect(sources.map((s) => s.page), q.question).toContain(q.pages[0]);
    for (const source of sources) {
      expect(source.file, q.question).toBe(ASK_FILE);
      expect(quoteIsOn(askPageText(source.page), source.quote), `${q.question}: “${source.quote}” on page ${source.page}`).toBe(true);
    }
    // A2: a numbered source follows the statement.
    await expect(turn(page, i).getByRole('button', { name: 'Source 1' })).toBeVisible();
  }

  // A3: a source opens its page with the quoted passage highlighted.
  await turn(page, 0).getByRole('link', { name: new RegExp(`${ASK_FILE}, page 3`) }).click();
  await expect(page.getByRole('heading', { name: ASK_FILE, level: 1 })).toBeVisible();
  await expect(page.getByText('Page 3, source 1 of 1')).toBeVisible();
  await expect(page.locator('mark')).toContainText('robust against outliers');
  await page.getByRole('link', { name: 'Back to the answer' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/courses/${courseId}/ask/`));
  await expect(page.locator('.ask-turn')).toHaveCount(25);
});
