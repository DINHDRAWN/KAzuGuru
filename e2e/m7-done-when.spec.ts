/**
 * Milestone 7, "Done when" (SPEC, Build milestones): due dates follow rule R2 and never pass the
 * exam date. The rule itself is checked day by day in shared/src/repetition.test.ts; here the
 * app shows it, with the browser's clock moved forward.
 */
import type { Page } from '@playwright/test';
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { courseWithFiles } from './ask-helpers.ts';
import { expect, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

const DAY = 86_400_000;

/** Answers the exercise on screen: right (the fake AI's first option) or wrong. */
async function answer(page: Page, right: boolean) {
  await page.getByRole('group', { name: 'Answers' }).getByRole('button').nth(right ? 0 : 1).click();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByRole('heading', { name: right ? 'Correct' : 'Not quite' })).toBeVisible();
}

const dueOnHome = (page: Page) => page.getByRole('region', { name: 'Exercises due' });

test('M7 done when: exercises come back after 1, then 3 days, and never on the exam day', async ({ page }) => {
  test.setTimeout(240_000);
  const start = new Date();
  start.setHours(9, 0, 0, 0);
  await page.clock.install({ time: start });
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);

  await page.goto(`/courses/${courseId}/create`);
  await page.getByRole('button', { name: 'Open text', exact: true }).click();
  for (let i = 10; i > 2; i--) await page.getByRole('button', { name: 'Fewer' }).click();
  await page.getByRole('button', { name: 'Create 2 exercises' }).click();
  await expect(page.getByRole('heading', { name: '2 exercises are ready' })).toBeVisible({ timeout: 60_000 });

  // Day 0: one right, one wrong. Never practised before, so nothing was due.
  await page.goto('/');
  await expect(dueOnHome(page)).toContainText('0exercises due');
  await page.goto(`/courses/${courseId}/practice`);
  await answer(page, true);
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await answer(page, false);
  await page.goto('/');
  await expect(dueOnHome(page)).toContainText('0exercises due');

  // Day 1: both come back (R2: 1 day, whether right or wrong the first time).
  await page.clock.setSystemTime(start.getTime() + DAY);
  await page.reload();
  await expect(dueOnHome(page)).toContainText('2exercises due');
  await expect(dueOnHome(page)).toContainText('2 from Statistics');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Courses' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Statistics' })).toContainText('2 exercises due today');
  await page.goto(`/courses/${courseId}`);
  await expect(page.getByRole('button', { name: 'Practise, 2 due' })).toBeVisible();

  // Both right now: up one step, 3 days.
  await page.goto('/');
  await page.getByRole('link', { name: 'Start practice' }).click();
  await expect(page.getByText('1/2', { exact: true })).toBeVisible();
  await answer(page, true);
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await answer(page, true);
  await page.goto('/');
  await expect(dueOnHome(page)).toContainText('0exercises due');

  // Day 3: not yet. Day 4: both due again.
  await page.clock.setSystemTime(start.getTime() + 3 * DAY);
  await page.reload();
  await expect(dueOnHome(page)).toContainText('0exercises due');
  await page.clock.setSystemTime(start.getTime() + 4 * DAY);
  await page.reload();
  await expect(dueOnHome(page)).toContainText('2exercises due');

  // R3: with the exam on day 4, nothing is due on the exam day itself.
  const exam = new Date(start.getTime() + 4 * DAY);
  const examDate = `${exam.getFullYear()}-${String(exam.getMonth() + 1).padStart(2, '0')}-${String(exam.getDate()).padStart(2, '0')}`;
  await page.goto(`/courses/${courseId}/edit`);
  await page.getByLabel(/Exam date/).fill(examDate);
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect(page).toHaveURL(new RegExp(`/courses/${courseId}$`));
  await page.goto('/');
  await expect(dueOnHome(page)).toContainText('0exercises due');

  // R4: the weakest topics show the score out of 100.
  await expect(page.getByRole('region', { name: 'Weakest topics' })).toBeVisible();
});
