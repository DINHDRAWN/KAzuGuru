/** Milestone 5: creating, grading and downloading, with the fake AI on the Docker test stack. */
import type { Page } from '@playwright/test';
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { askInApp, courseWithFiles, shownSources } from './ask-helpers.ts';
import { expect, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

async function createSet(page: Page, courseId: string, types: string[], count: number) {
  await page.goto(`/courses/${courseId}/create`);
  // Start from no types, then tick the ones asked for.
  for (const t of ['Multiple choice', 'Open text']) await page.getByRole('button', { name: t, exact: true }).click();
  for (const t of types) await page.getByRole('button', { name: t, exact: true }).click();
  for (let i = 10; i > count; i--) await page.getByRole('button', { name: 'Fewer' }).click();
  await page.getByRole('button', { name: `Create ${count} ${count === 1 ? 'exercise' : 'exercises'}` }).click();
  await expect(page.getByRole('heading', { name: count === 1 ? 'The exercise is ready' : `${count} exercises are ready` })).toBeVisible({
    timeout: 60_000,
  });
}

test('points can be changed by hand, and a wrong exercise leaves practice (E7, E8)', async ({ page }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await createSet(page, courseId, ['Multiple choice'], 2);
  await page.getByRole('button', { name: 'Practise the 2' }).click();

  await page.getByRole('group', { name: 'Answers' }).getByRole('button').nth(1).click();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByRole('heading', { name: 'Not quite' })).toBeVisible();
  await expect(page.getByLabel('0 of 1 points')).toBeVisible();
  await expect(page.getByText('✓ Correct answer')).toBeVisible();
  await expect(page.getByText('✕ Your answer')).toBeVisible();

  // E8: points by hand count over the device's grade.
  await page.getByRole('button', { name: 'Change points' }).click();
  await page.getByRole('dialog', { name: 'Change points' }).getByLabel(/Points, out of 1/).fill('1');
  await page.getByRole('button', { name: 'Save points' }).click();
  await expect(page.getByLabel('1 of 1 points')).toBeVisible();

  // E7: reported as wrong, it leaves practice.
  await page.getByRole('button', { name: 'Report as wrong' }).click();
  await page.getByRole('dialog', { name: 'Report as wrong?' }).getByRole('button', { name: 'Report as wrong' }).click();
  await expect(page.getByRole('button', { name: 'Reported as wrong' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await page.getByRole('link', { name: 'Close practice' }).click();
  await page.getByRole('button', { name: 'Start a new practice' }).click();
  await expect(page.getByText('1/1', { exact: true })).toBeVisible();
});

test('a practice that is not finished can be continued, and a source leads back to its exercise', async ({ page }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await createSet(page, courseId, ['Multiple choice'], 3);
  await page.getByRole('button', { name: 'Practise the 3' }).click();
  await page.getByRole('group', { name: 'Answers' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Check answer' }).click();

  // The source opens, and back leads to the exercise, not to the course.
  await page.locator('.source-page-link').first().click();
  await expect(page.getByRole('link', { name: 'Back to the exercise' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Exercises from this page' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to the exercise' }).click();
  await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();

  // Leaving in the middle: the course offers to continue where it stopped.
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await page.getByRole('link', { name: 'Close practice' }).click();
  const resume = page.getByRole('button', { name: /Continue practice/ });
  await expect(resume).toContainText('1 of 3 done');
  await resume.click();
  await expect(page.getByText('2/3', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check answer' })).toBeVisible();
});

test('an open answer is graded by the AI per criterion, also from a photo (E5, E6)', async ({ page }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await createSet(page, courseId, ['Open text'], 2);
  await page.getByRole('button', { name: 'Practise the 2' }).click();

  const task = (await page.locator('.exercise-task').textContent()) ?? '';
  await page.getByLabel('Your answer').fill(`In my words: ${/"([^"]+)"/.exec(task)![1]}`);
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByRole('heading', { name: 'All points' })).toBeVisible({ timeout: 30_000 });
  const criteria = page.getByRole('list', { name: 'Points per criterion' });
  await expect(criteria.getByRole('listitem')).toHaveCount(2);
  await expect(criteria).toContainText('“In my words');
  await page.getByRole('button', { name: 'Next exercise' }).click();

  // E6: a photo of a handwritten answer.
  await page.locator('input[type="file"]').setInputFiles({ name: 'answer.png', mimeType: 'image/png', buffer: makePng() });
  await expect(page.getByRole('img', { name: 'Photo of your handwritten answer' })).toBeVisible();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByRole('heading', { name: 'Some points missing' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel('0 of 2 points')).toBeVisible();
});

test('a code answer has line numbers and a row of keys (DESIGN.md)', async ({ page }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await createSet(page, courseId, ['Code'], 1);
  await page.getByRole('button', { name: 'Practise it' }).click();
  const code = page.getByLabel(/^Your code/);
  await code.fill('def text():\n');
  await code.press('End');
  await page.getByRole('group', { name: 'Insert characters' }).getByRole('button', { name: 'Tab' }).click();
  await code.pressSequentially('return 1');
  await expect(code).toHaveValue('def text():\n    return 1');
  await expect(page.getByText('The AI reads your code but does not run it.')).toBeVisible();
});

test('an answer becomes an exercise with one tap (A8)', async ({ page }) => {
  test.setTimeout(120_000);
  await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await page.getByRole('link', { name: 'Ask', exact: true }).click();
  await askInApp(page, 'Is the median robust against outliers, unlike the mean?');
  await shownSources(page, 0);
  await page.getByRole('button', { name: 'Make exercise' }).click();
  await expect(page.getByRole('heading', { name: 'The exercise is ready' })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Practise it' }).click();
  await expect(page.getByText('1/1', { exact: true })).toBeVisible();
  // Made from the answer's source, page 3 of the script.
  await expect(page.locator('.exercise-task')).toContainText('median');
});

test('a course downloads its page images for offline use (SPEC, Download for offline)', async ({ page, account }) => {
  test.setTimeout(120_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages().slice(0, 4)) }]);
  await expect(page.getByText('Not on this device yet')).toBeVisible();
  await page.getByRole('button', { name: 'Download' }).click();
  const sheet = page.getByRole('dialog', { name: 'Download for offline' });
  await expect(sheet).toContainText('The original images of 4 pages, about 0.6 MB');
  await sheet.getByLabel('Create 50 more exercises first').uncheck();
  await sheet.getByRole('button', { name: 'Download' }).click();
  await expect(page.getByText(/^Downloaded on /)).toBeVisible({ timeout: 60_000 });
  const cached = await page.evaluate(async () => (await (await caches.open('page-images')).keys()).length);
  expect(cached).toBe(4);
  // No set was created.
  expect((await query('select id from exercise_sets where user_id = $1', [account.id])).length).toBe(0);
  expect(courseId).toBeTruthy();
});

/** A small valid PNG (a grey square), standing in for a photo. */
function makePng(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGklEQVR4nGNkYPjPQApgIkn1qIZRDaMahqoGAEMoAR+lcQ8LAAAAAElFTkSuQmCC',
    'base64',
  );
}
