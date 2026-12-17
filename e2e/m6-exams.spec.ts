/** Milestone 6: what comes after a mock exam, with the fake AI on the Docker test stack. */
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { courseWithFiles } from './ask-helpers.ts';
import { expect, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

test('exam questions are practised only after the exam; then all answers and weak topics (M4)', async ({ page }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await page.goto(`/courses/${courseId}/create?mode=exam`);
  for (let p = 40; p > 10; p -= 5) await page.getByRole('button', { name: 'Less total points' }).click();
  await page.getByRole('button', { name: 'Create a 60-minute mock exam' }).click();
  await expect(page.getByRole('heading', { name: 'Mock exam 1 is ready' })).toBeVisible({ timeout: 60_000 });

  // Before the exam, its questions (and solutions) are not in practice.
  await page.goto(`/courses/${courseId}`);
  await page.getByRole('button', { name: 'Practise', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Practise', exact: true })).toHaveAccessibleDescription(/No exercises yet/);

  await page.getByRole('button', { name: 'Mock exams' }).click();
  const row = page.getByRole('list', { name: 'Mock exams' }).getByRole('listitem');
  await expect(row).toContainText('Not taken yet');
  await row.getByRole('link').click();
  await page.getByRole('button', { name: 'Start the exam' }).click();
  // Answers nothing on purpose; then hands in.
  await page.getByRole('button', { name: 'Hand in' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Hand in now?' })).toContainText('Questions 1 and 2 are still open.');
  await page.getByRole('dialog', { name: 'Hand in now?' }).getByRole('button', { name: 'Hand in' }).click();
  await expect(page.locator('.exam-score')).toContainText('0of 10 points');

  await page.getByRole('link', { name: 'All answers' }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('article').first()).toContainText('Not answered');
  await page.getByRole('link', { name: 'Back to the result' }).click();

  await page.getByRole('button', { name: 'Practise weak topics' }).click();
  await expect(page.getByText('1/2', { exact: true })).toBeVisible();
  await page.goto(`/courses/${courseId}?tab=exams`);
  await expect(page.getByRole('list', { name: 'Mock exams' }).getByRole('listitem')).toContainText('Last result: 0 of 10 points');
});
