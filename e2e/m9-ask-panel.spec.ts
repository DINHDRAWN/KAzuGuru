/** Milestone 9: Ask as a panel over the course (A9), with the fake AI on the Docker test stack. */
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { askInApp, courseWithFiles, openAsk, shownSources, turn } from './ask-helpers.ts';
import { expect, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

const QUESTION = 'Is the median robust against outliers, unlike the mean?';

test('Ask opens as a panel over the course and keeps its conversation during the visit (A9)', async ({ page }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await page.goto(`/courses/${courseId}`);
  const panel = page.getByRole('dialog', { name: 'Ask' });

  // The bar opens the panel without leaving the course; the keyboard is open.
  await openAsk(page);
  await expect(page.getByLabel('Your question')).toBeFocused();
  await expect(panel.getByRole('heading', { name: 'Ideas to start' })).toBeVisible();
  await askInApp(page, QUESTION);
  await shownSources(page, 0);

  // The chevron closes it; reopening it in the same visit keeps the conversation.
  await panel.getByRole('button', { name: 'Close Ask' }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/courses/${courseId}$`));
  await expect(page.getByRole('heading', { name: 'Statistics', level: 1 })).toBeVisible();
  await openAsk(page);
  await expect(turn(page, 0)).toContainText(QUESTION);

  // Escape (Back on a phone) closes it too, and the conversation is still there.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await openAsk(page);
  await expect(turn(page, 0)).toContainText(QUESTION);

  // The browser's Back closes it as well.
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Statistics', level: 1 })).toBeVisible();

  // A source opened from the panel comes back to the same conversation.
  await openAsk(page);
  await turn(page, 0).getByRole('link', { name: new RegExp(`${ASK_FILE}, page 3`) }).click();
  await page.getByRole('link', { name: 'Back to the answer' }).first().click();
  await expect(panel).toBeVisible();
  await expect(turn(page, 0)).toContainText(QUESTION);

  // A new visit to the course starts a new conversation.
  await page.goto('/courses');
  await expect(page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /^Statistics/ }).click();
  await openAsk(page);
  await expect(page.locator('.ask-turn')).toHaveCount(0);
  await expect(panel.getByRole('heading', { name: 'Ideas to start' })).toBeVisible();
});

test('dragging the panel down closes it, dragging it up fills the screen (A9)', async ({ page }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await page.goto(`/courses/${courseId}`);
  const panel = page.getByRole('dialog', { name: 'Ask' });
  await openAsk(page);
  const handle = page.locator('.ask-panel-top');

  async function drag(dy: number) {
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 3;
    const y = box.y + 10;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy / 2);
    await page.mouse.move(x, y + dy);
    await page.mouse.up();
  }

  const top = async () => (await panel.boundingBox())!.y;
  expect(await top()).toBeGreaterThan(40);
  await drag(-80);
  await expect.poll(top).toBeLessThan(5);
  await drag(200);
  await expect(panel).toBeHidden();
});
