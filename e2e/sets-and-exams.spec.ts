/**
 * E11, M6, M7: exercise sets are listed and practised again at any time, renamed and deleted; a mock
 * exam is renamed and deleted with its questions and results, and shows all its results. Fake AI
 * on the Docker test stack; test data lives only here.
 */
import type { Page } from '@playwright/test';
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { courseWithFiles } from './ask-helpers.ts';
import { expect, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';

async function createSet(page: Page, courseId: string, count: number) {
  await page.goto(`/courses/${courseId}/create`);
  // Multiple choice only, so the answers are graded on the device.
  await page.getByRole('button', { name: 'Open text', exact: true }).click();
  for (let i = 10; i > count; i--) await page.getByRole('button', { name: 'Fewer' }).click();
  await page.getByRole('button', { name: `Create ${count} ${count === 1 ? 'exercise' : 'exercises'}` }).click();
  await expect(page.getByRole('heading', { name: count === 1 ? 'The exercise is ready' : `${count} exercises are ready` })).toBeVisible({
    timeout: 60_000,
  });
}

const setRows = (page: Page) => page.getByRole('list', { name: 'Exercise sets' }).getByRole('listitem');

async function handIn(page: Page) {
  await page.getByRole('button', { name: 'Hand in' }).first().click();
  await page.getByRole('dialog', { name: 'Hand in now?' }).getByRole('button', { name: 'Hand in' }).click();
  await expect(page.locator('.exam-score')).toContainText(/of 10 points/);
}

test('exercise sets are listed, practised again at any time, renamed and deleted (E11)', async ({ page, account }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await page.goto(`/courses/${courseId}?tab=sets`);
  await expect(page.getByText('The exercises you create appear here, to practise again at any time.')).toBeVisible();

  await createSet(page, courseId, 2);
  await expect(page.getByText('Exercises 1 · Statistics')).toBeVisible();
  // Answer the first one, then leave the practice halfway.
  await page.getByRole('button', { name: 'Practise the 2' }).click();
  await page.getByRole('group', { name: 'Answers' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await expect(page.getByLabel(/of 1 points?/)).toBeVisible();

  await createSet(page, courseId, 1);
  await page.goto(`/courses/${courseId}?tab=sets`);
  await expect(setRows(page)).toHaveCount(2);
  await expect(setRows(page).first()).toContainText('Exercises 2');
  await expect(setRows(page).first()).toContainText('1 exercise · Whole course');
  await expect(setRows(page).first()).toContainText('Not practised yet');
  await expect(setRows(page).nth(1)).toContainText('Exercises 1');
  await expect(setRows(page).nth(1)).toContainText('2 exercises · Whole course');
  await expect(setRows(page).nth(1)).toContainText(/Last practised today, \d\d:\d\d/);
  // Scored like a topic, in the margin: the one answer was right.
  await expect(setRows(page).nth(1)).toContainText('100 out of 100');
  await expect(setRows(page).first()).toContainText('no score yet');

  // Rename; an empty title is refused.
  await setRows(page).nth(1).getByRole('link').click();
  await page.getByRole('link', { name: 'Edit Exercises 1' }).click();
  await page.getByLabel('Title').fill('  ');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Enter a name for the set.')).toBeVisible();
  await page.getByLabel('Title').fill('Woche 1');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Woche 1 · Statistics')).toBeVisible();

  // Practised again from its page: the round left halfway continues at the second exercise.
  await page.getByRole('button', { name: 'Practise the 2' }).click();
  await expect(page.getByText('2/2', { exact: true })).toBeVisible();

  // Delete, after the warning; Keep it changes nothing.
  await page.goto(`/courses/${courseId}?tab=sets`);
  await setRows(page).filter({ hasText: 'Woche 1' }).getByRole('link').click();
  await page.getByRole('link', { name: 'Edit Woche 1' }).click();
  await page.getByRole('button', { name: 'Delete these exercises' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Woche 1?' });
  await expect(dialog).toContainText(
    'Its 2 exercises and your answers to them are removed, also from your topic scores and repetition. This cannot be undone.',
  );
  await dialog.getByRole('button', { name: 'Keep it' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Delete these exercises' }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(new RegExp(`/courses/${courseId}\\?tab=sets$`));
  await expect(setRows(page)).toHaveCount(1);
  await expect(setRows(page)).toContainText('Exercises 2');

  // On the server: the set and its exercises are deleted; the answer stays as an attempt (rule 2).
  await expect
    .poll(async () => {
      const rows = await query<{ title: string; set_gone: boolean; left: number; attempts: number }>(
        `select s.title, s.deleted_at is not null as set_gone,
                (select count(*)::int from exercises e where e.set_id = s.id and e.deleted_at is null) as left,
                (select count(*)::int from attempts a join exercises e on e.id = a.exercise_id where e.set_id = s.id) as attempts
           from exercise_sets s where s.user_id = $1 and s.course_id = $2 order by s.created_at`,
        [account.id, courseId],
      );
      return rows;
    }, { timeout: 20_000 })
    .toEqual([
      { title: 'Woche 1', set_gone: true, left: 0, attempts: 1 },
      { title: 'Exercises 2', set_gone: false, left: 1, attempts: 0 },
    ]);
});

test('a mock exam shows all its results, is renamed, and is deleted with its questions and results (M6, M7)', async ({ page, account }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithFiles(page, 'Statistics', [{ name: ASK_FILE, buffer: makePdf(askCoursePages()) }]);
  await page.goto(`/courses/${courseId}/create?mode=exam`);
  // Multiple choice only: graded on the device at once.
  await page.getByRole('button', { name: 'Open text', exact: true }).click();
  for (let p = 40; p > 10; p -= 5) await page.getByRole('button', { name: 'Less total points' }).click();
  await page.getByRole('button', { name: 'Create a 60-minute mock exam' }).click();
  await expect(page.getByRole('heading', { name: 'Mock exam 1 is ready' })).toBeVisible({ timeout: 60_000 });
  const examPath = new URL(page.url()).pathname.replace('/sets/', '/exams/');

  // Taken twice: the first time with one answer, the second time with none.
  await page.goto(examPath);
  await page.getByRole('button', { name: 'Start the exam' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1', level: 1 })).toBeVisible();
  await page.getByRole('group', { name: 'Answers' }).getByRole('button').first().click();
  await handIn(page);
  const firstResult = new URL(page.url()).pathname;
  // One sitting: no list of results yet.
  await expect(page.getByRole('heading', { name: 'All results' })).toHaveCount(0);
  await page.goto(examPath);
  await page.getByRole('button', { name: 'Take it again' }).click();
  await handIn(page);

  const results = page.getByRole('list', { name: 'All results' }).getByRole('listitem');
  await expect(results).toHaveCount(2);
  await expect(results.first()).toHaveAttribute('aria-current', 'true');
  await expect(results.first()).toContainText(/today, \d\d:\d\d/);
  await expect(results.first()).toContainText('This result · 1 of 60 minutes');
  await expect(results.first()).toContainText('0/10');
  await expect(results.nth(1)).not.toContainText('0/10');
  await results.nth(1).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`${firstResult}$`));
  await expect(results.nth(1)).toHaveAttribute('aria-current', 'true');

  // Its questions can be practised now that it was taken.
  await page.goto(`/courses/${courseId}`);
  await page.getByRole('button', { name: 'Practise', exact: true }).click();
  await expect(page).toHaveURL(/\/practice$/);

  // Rename.
  await page.goto(examPath);
  await page.getByRole('link', { name: 'Edit Mock exam 1' }).click();
  await page.getByLabel('Title').fill('Probeklausur Statistik');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Probeklausur Statistik', level: 1 })).toBeVisible();
  await page.goto(`/courses/${courseId}?tab=exams`);
  await expect(page.getByRole('list', { name: 'Mock exams' })).toContainText('Probeklausur Statistik');

  // Delete, after the warning.
  await page.goto(examPath);
  await page.getByRole('link', { name: 'Edit Probeklausur Statistik' }).click();
  await page.getByRole('button', { name: 'Delete mock exam' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Probeklausur Statistik?' });
  await expect(dialog).toContainText(
    'Its 2 questions and all 2 results are removed, also from your topic scores and repetition. This cannot be undone.',
  );
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Your mock exams appear here.')).toBeVisible();

  // Its questions are gone from practice too.
  await page.getByRole('button', { name: 'Practise', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Practise', exact: true })).toHaveAccessibleDescription(/No exercises yet/);

  // On the server: the exam, its set, questions and sittings are deleted; the answers stay (rule 2).
  await expect
    .poll(async () => {
      const rows = await query<{ title: string; exam: boolean; set: boolean; questions: number; runs: number; attempts: number }>(
        `select x.title, x.deleted_at is not null as exam,
                (select deleted_at is not null from exercise_sets where id = x.id) as set,
                (select count(*)::int from exercises where set_id = x.id and deleted_at is null) as questions,
                (select count(*)::int from exam_runs where exam_id = x.id and deleted_at is null) as runs,
                (select count(*)::int from attempts a join exam_runs r on r.id = a.exam_run_id where r.exam_id = x.id) as attempts
           from exams x where x.user_id = $1`,
        [account.id],
      );
      return rows;
    }, { timeout: 20_000 })
    .toEqual([{ title: 'Probeklausur Statistik', exam: true, set: true, questions: 0, runs: 0, attempts: 1 }]);
});
