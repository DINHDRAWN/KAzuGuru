/**
 * Milestone 6, "Done when" (SPEC, Build milestones): a full exam is taken in flight mode, including
 * closing and reopening the app.
 *
 * With the fake AI on the Docker test stack: the exam is created online (the fake AI plans
 * questions of 5 points: multiple choice, open text and numeric in turn), then everything else
 * happens offline. Back online, the open answer is graded by the AI.
 */
import type { Page } from '@playwright/test';
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { courseWithFiles } from './ask-helpers.ts';
import { expect, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

async function createExam(page: Page, courseId: string, minutes: number, points: number) {
  await page.goto(`/courses/${courseId}?tab=exams`);
  await page.getByRole('link', { name: 'Create mock exam' }).click();
  await expect(page.getByRole('button', { name: 'Mock exam', pressed: true })).toBeVisible();
  await page.getByRole('button', { name: 'Numeric', exact: true }).click();
  for (let m = 60; m > minutes; m -= 5) await page.getByRole('button', { name: 'Less minutes' }).click();
  for (let p = 40; p > points; p -= 5) await page.getByRole('button', { name: 'Less total points' }).click();
  await page.getByRole('button', { name: `Create a ${minutes}-minute mock exam` }).click();
  await expect(page.getByRole('heading', { name: 'Mock exam 1 is ready', level: 1 })).toBeVisible({ timeout: 60_000 });
}

test('M6 done when: a full exam is taken in flight mode, including closing and reopening the app', async ({ page, context, account }) => {
  test.setTimeout(240_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await createExam(page, courseId, 60, 20);

  // Flight mode from here on; the installed app keeps working.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Start the exam' }).click();
  await page.getByRole('button', { name: 'Start the exam' }).click();

  await expect(overview(page).getByRole('button')).toHaveCount(4);
  await expect(page.getByRole('timer')).toHaveText(/^(60:00|59:\d\d)$/);
  // M4: no solution is shown during the exam.
  await expect(page.getByText('Solution')).toHaveCount(0);

  // Multiple choice: the first option (the fake AI's correct one). Open text: an answer, marked for
  // review. The numeric question stays open.
  let openQuestion = 0;
  let numericQuestion = 0;
  for (let q = 1; q <= 4; q++) {
    await overview(page).getByRole('button', { name: new RegExp(`^Question ${q}`) }).click();
    await expect(page.getByRole('heading', { name: `Question ${q}`, level: 1 })).toBeVisible();
    if (await page.getByRole('group', { name: 'Answers' }).isVisible()) {
      await page.getByRole('group', { name: 'Answers' }).getByRole('button').first().click();
    } else if (await page.getByLabel('Your answer').isVisible()) {
      const task = (await page.locator('.exercise-task').textContent()) ?? '';
      await page.getByLabel('Your answer').fill(`In my words: ${/"([^"]+)"/.exec(task)![1]}`);
      await page.getByRole('button', { name: 'Mark for review' }).click();
      openQuestion = q;
    } else {
      numericQuestion = q;
    }
  }
  expect(openQuestion * numericQuestion).toBeGreaterThan(0);
  await expect(page.getByText(/Saved on this/)).toBeVisible();
  await expect(overview(page).getByRole('button', { name: `Question ${openQuestion}, answered, marked for review` })).toBeVisible();

  // The app is closed and opened again, still offline: answers and time are kept.
  const url = page.url();
  const before = await page.getByRole('timer').textContent();
  await page.close();
  page = await context.newPage();
  await page.goto(url);
  await expect(page.getByRole('timer')).toBeVisible();
  const after = (await page.getByRole('timer').textContent())!;
  expect(after <= before!).toBe(true);
  await expect(overview(page).getByRole('button', { name: `Question ${openQuestion}, answered, marked for review` })).toBeVisible();
  await overview(page).getByRole('button', { name: new RegExp(`^Question ${openQuestion}`) }).click();
  await expect(page.getByLabel('Your answer')).toHaveValue(/^In my words: /);

  // M5: before handing in, the open and marked questions are named.
  await page.getByRole('button', { name: 'Hand in' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Hand in now?' });
  await expect(sheet).toContainText(`Question ${numericQuestion} is still open. You marked question ${openQuestion} for review.`);
  await sheet.getByRole('button', { name: 'Keep working' }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('button', { name: 'Hand in' }).first().click();
  await sheet.getByRole('button', { name: 'Hand in' }).click();

  // M4: the result by topic, offline; the open answer waits for the AI.
  await expect(page.getByRole('heading', { name: 'Mock exam 1', level: 1 })).toBeVisible();
  await expect(page.getByText(/^Handed in after 1 of 60 minutes$/)).toBeVisible();
  await expect(page.locator('.exam-score')).toContainText('10of 20 points graded so far');
  await expect(page.getByText('5 more points are still open')).toBeVisible();
  await expect(page.getByText('1 open answer waits for AI grading')).toBeVisible();
  await expect(page.getByText('They are sent when you are back online.', { exact: false })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Points by topic' }).getByRole('listitem')).toContainText(['Whole course']);

  // Back online: the answers reach the server, and the AI grade follows. In a full test run the
  // grading job can wait behind other tests' jobs on the same server, so this may take a while.
  await context.setOffline(false);
  await page.reload();
  await expect(page.locator('.exam-score')).toContainText('15of 20 points', { timeout: 90_000 });
  const attempts = await query<{ n: number }>('select count(*)::int as n from attempts where user_id = $1 and exam_run_id is not null', [account.id]);
  expect(attempts[0]!.n).toBe(3);
});

test('the exam is handed in by itself when the time is up (M3)', async ({ page }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await createExam(page, courseId, 10, 10);
  await page.getByRole('button', { name: 'Start the exam' }).click();
  await page.clock.install();
  await page.getByRole('button', { name: 'Start the exam' }).click();
  await expect(page.getByRole('timer')).toHaveText(/^(10:00|09:\d\d)$/);
  await page.getByRole('group', { name: 'Answers' }).getByRole('button').first().click();
  await page.clock.fastForward('10:05');
  await expect(page.getByRole('heading', { name: 'Mock exam 1', level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.exam-score')).toContainText('of 10 points');
});

const overview = (page: Page) => page.getByRole('navigation', { name: 'Questions' });
