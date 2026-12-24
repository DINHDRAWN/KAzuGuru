/**
 * The end of a practice round, Home's next step, scores in the margin, and taps that show at once.
 * Fake AI on the Docker test stack: its multiple choice answer A is the correct one. Test data
 * lives only here.
 */
import type { Page } from '@playwright/test';
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { expect, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

const TOPIC = 'Descriptive statistics';

/** A course with one topic, the statistics script and a set of multiple choice exercises. */
async function courseWithSet(page: Page, count: number): Promise<string> {
  await page.goto('/courses/new');
  await page.getByLabel('Name').fill('Statistics');
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name: 'Statistics', level: 1 })).toBeVisible();
  const courseId = new URL(page.url()).pathname.split('/')[2]!;
  await page.goto(`/courses/${courseId}/topics`);
  await page.getByLabel('New topic').fill(TOPIC);
  await page.getByLabel('New topic').press('Enter');
  await expect(page.getByRole('button', { name: `Delete ${TOPIC}` })).toBeVisible();
  await page.goto(`/courses/${courseId}/material/new`);
  await page.locator('input[type="file"]').setInputFiles({ name: ASK_FILE, mimeType: 'application/pdf', buffer: makePdf(askCoursePages()) });
  await page.getByRole('button', { name: 'Add to course' }).click();
  await expect(page.getByRole('list', { name: 'Files' }).getByRole('listitem')).toContainText(/\d+ pages/, { timeout: 120_000 });
  await page.goto(`/courses/${courseId}/create`);
  await page.getByRole('button', { name: 'Open text', exact: true }).click();
  for (let i = 10; i > count; i--) await page.getByRole('button', { name: 'Fewer' }).click();
  await page.getByRole('button', { name: `Create ${count} exercises` }).click();
  await expect(page.getByRole('heading', { name: `${count} exercises are ready` })).toBeVisible({ timeout: 60_000 });
  return courseId;
}

/** Answers the exercise shown: A is right, B is wrong. Then goes on. */
async function answer(page: Page, right: boolean) {
  await page.getByRole('group', { name: 'Answers' }).getByRole('button').nth(right ? 0 : 1).click();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByRole('heading', { name: right ? 'Correct' : 'Not quite' })).toBeVisible();
  await page.getByRole('button', { name: /^(Next exercise|Finish)$/ }).click();
}

const answers = (page: Page) => page.getByRole('list', { name: 'Your answers' }).getByRole('listitem');

test('a round ends with its points, every answer, when they come back, and the ones missed to practise again', async ({ page }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithSet(page, 3);
  await page.getByRole('button', { name: 'Practise the 3' }).click();
  await answer(page, true);
  await answer(page, false);
  await answer(page, false);

  await expect(page.getByRole('heading', { name: 'Practice done' })).toBeVisible();
  await expect(page.getByText('You answered 3 of 3 exercises.')).toBeVisible();
  await expect(page.locator('.exam-score')).toHaveText('1of 3 points');
  // R2: answered for the first time, each one comes back after 1 day.
  await expect(page.getByText('They come back on Home tomorrow.')).toBeVisible();
  await expect(answers(page)).toHaveCount(3);
  await expect(answers(page).nth(0)).toContainText('All points');
  await expect(answers(page).nth(0)).toContainText('1/1');
  await expect(answers(page).nth(1)).toContainText('No points');
  await expect(answers(page).nth(1)).toContainText('0/1');

  // An answer opens its solution again; going on comes back to the end of the round.
  await answers(page).nth(1).getByRole('button').click();
  await expect(page.getByRole('heading', { name: 'Not quite' })).toBeVisible();
  await expect(page.getByLabel('Exercise 2 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'Practice done' })).toBeVisible();

  // The two missed ones, at once.
  await page.getByRole('button', { name: 'Practise the 2 you missed' }).click();
  await expect(page.getByLabel('Exercise 1 of 2')).toBeVisible();
  await answer(page, true);
  await answer(page, true);
  await expect(page.locator('.exam-score')).toHaveText('2of 2 points');
  await expect(page.getByRole('button', { name: /you missed/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Practise again' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the course' }).click();

  // The set's score in the margin, like a topic's (R4): 3 of 5 answers right.
  await page.goto(`/courses/${courseId}?tab=sets`);
  await expect(page.getByRole('list', { name: 'Exercise sets' }).getByRole('listitem')).toContainText('60 out of 100');
});

test('with nothing due, Home offers the weakest topic, and practice started there closes back to Home', async ({ page }) => {
  test.setTimeout(180_000);
  await courseWithSet(page, 2);
  await page.getByRole('button', { name: 'Practise the 2' }).click();
  await answer(page, false);
  await answer(page, true);

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Exercises due' })).toContainText('0exercises due');
  await page.getByRole('link', { name: `Practise ${TOPIC}`, exact: true }).click();
  await expect(page).toHaveURL(/\/practice\?topics=[^&]+&from=home$/);
  await expect(page.getByLabel('Exercise 1 of 2')).toBeVisible();
  await page.getByRole('link', { name: 'Close practice' }).click();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();

  // A weakest topic opens its practice too; the round ends with "Back to Home".
  await page.getByRole('link', { name: `Practise ${TOPIC} Statistics`, exact: true }).click();
  await answer(page, true);
  await answer(page, true);
  await page.getByRole('button', { name: 'Back to Home' }).click();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
});

test('a tap shows at once, and a quick second tap does not zoom the page', async ({ page }) => {
  await page.goto('/courses');
  // The page has finished fading in (milestone 10) before anything is measured.
  await page.locator('.tab-page').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const add = page.getByRole('link', { name: 'Add' });
  const look = () => add.evaluate((el) => ({ layer: getComputedStyle(el).backgroundImage, touch: getComputedStyle(el).touchAction }));
  expect(await look()).toEqual({ layer: 'none', touch: 'manipulation' });
  const box = (await add.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  expect((await look()).layer).toContain('linear-gradient');
  // The layer never moves anything.
  expect(await add.boundingBox()).toEqual(box);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  expect((await look()).layer).toBe('none');
});
