/**
 * Milestone 5, "Done when" (SPEC, Build milestones): a saved set can be practised offline.
 * (The other half, the 30-exercise quality check, is a manual review: npm run check:exercises.)
 *
 * With the fake AI on the Docker test stack: a set is created online, then the browser goes
 * offline and the set is practised, with the app closed and opened again in between. Multiple
 * choice and numbers are graded on the device; an open answer is graded by hand, and the AI grade
 * follows once the device is online again.
 */
import type { Page } from '@playwright/test';
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { courseWithFiles } from './ask-helpers.ts';
import { expect, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

/** Creates a set of six: multiple choice, numeric and open text, in turn. */
export async function createSixExercises(page: Page, courseId: string) {
  await page.goto(`/courses/${courseId}`);
  await page.getByRole('link', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Create', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Statistics script/, pressed: true })).toBeVisible();
  await page.getByRole('button', { name: 'Numeric', exact: true }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Fewer' }).click();
  await page.getByRole('button', { name: 'Create 6 exercises' }).click();
  await expect(page.getByRole('heading', { name: '6 exercises are ready', level: 1 })).toBeVisible({ timeout: 60_000 });
}

/** Answers the exercise on screen correctly, as far as the fake AI's exercises allow. */
async function answer(page: Page) {
  const choices = page.getByRole('group', { name: 'Answers' });
  if (await choices.isVisible()) {
    // The fake AI's correct option is the first one.
    await choices.getByRole('button').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    return 'multiple_choice';
  }
  const result = page.getByLabel('Result');
  if (await result.isVisible()) {
    const task = (await page.locator('.exercise-task').textContent()) ?? '';
    const sentence = /"([^"]+)"/.exec(task)![1]!;
    await result.fill(String(sentence.split(' ').length));
    await page.getByLabel('Working, not graded').fill('counted the words');
    await page.getByRole('button', { name: 'Check answer' }).click();
    return 'numeric';
  }
  const task = (await page.locator('.exercise-task').textContent()) ?? '';
  await page.getByLabel('Your answer').fill(`In my words: ${/"([^"]+)"/.exec(task)?.[1] ?? task}`);
  await page.getByRole('button', { name: 'Check answer' }).click();
  return 'open_text';
}

test('M5 done when: a saved set can be practised offline', async ({ page, context, account }) => {
  test.setTimeout(240_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await createSixExercises(page, courseId);

  // The app is installed: its service worker serves it without the server.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Practise the 6' }).click();

  for (let n = 1; n <= 6; n++) {
    await expect(page.getByText(`${n}/6`, { exact: true })).toBeVisible();
    const type = await answer(page);
    if (type === 'open_text') {
      // Offline: compare with the model solution and give yourself points.
      await expect(page.getByRole('heading', { name: 'Compare with the model solution' })).toBeVisible();
      for (const group of await page.getByRole('region', { name: 'Your points' }).getByRole('group').all()) {
        await group.getByRole('button').last().click();
      }
      await page.getByRole('button', { name: /^Save 2 of 2 points$/ }).click();
      await expect(page.getByRole('heading', { name: 'Graded by you' })).toBeVisible();
      await expect(page.getByLabel('2 of 2 points')).toBeVisible();
    } else {
      // Graded on the device at once.
      await expect(page.getByRole('heading', { name: 'Correct' })).toBeVisible();
      await expect(page.getByLabel(/^(1|2) of (1|2) points$/)).toBeVisible();
    }

    if (n === 3) {
      // The app is closed and opened again, still offline; practice continues where it was.
      const url = page.url();
      const shown = await page.getByRole('heading', { level: 1 }).textContent();
      await page.close();
      const again = await context.newPage();
      await again.goto(url);
      page = again;
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(shown!);
    }
    await page.getByRole('button', { name: n === 6 ? 'Finish' : 'Next exercise' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Practice done' })).toBeVisible();
  await expect(page.getByText('You answered 6 of 6 exercises.')).toBeVisible();

  // Online again: the attempts reach the server, and the AI grades the open answers.
  await context.setOffline(false);
  await page.reload();
  await expect
    .poll(async () => (await query<{ n: number }>('select count(*)::int as n from attempts where user_id = $1', [account.id]))[0]!.n, {
      timeout: 30_000,
    })
    .toBe(6);
  const openAttempts = () =>
    query<{ grading_status: string; ai_score: number | null; self_score: number | null }>(
      `select a.grading_status, a.ai_score, a.self_score from attempts a join exercises e on e.id = a.exercise_id
        where a.user_id = $1 and e.type = 'open_text'`,
      [account.id],
    );
  await expect.poll(async () => (await openAttempts()).every((a) => a.grading_status === 'graded_by_ai'), { timeout: 30_000 }).toBe(true);
  const graded = await openAttempts();
  expect(graded.length).toBeGreaterThan(0);
  // The AI grade counts from now on; the points given by hand stay recorded.
  for (const a of graded) expect(a).toEqual({ grading_status: 'graded_by_ai', ai_score: 2, self_score: 2 });
});
