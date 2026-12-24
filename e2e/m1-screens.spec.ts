/** Milestone 1 screens: navigation, empty states, courses (C1) and topics (C4). Test data lives only here. */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const topicItems = (page: Page) => page.getByRole('list', { name: /Topics of/ }).getByRole('listitem');

async function addCourse(page: Page, name: string, examDate?: string) {
  await page.goto('/courses/new');
  await page.getByLabel('Name').fill(name);
  if (examDate) await page.getByLabel('Exam date, optional').fill(examDate);
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

async function addTopics(page: Page, names: string[]) {
  await page.getByRole('link', { name: /^(Add|Edit) topics$/ }).click();
  for (const name of names) {
    await page.getByLabel('New topic').fill(name);
    await page.getByLabel('New topic').press('Enter');
    await expect(topicItems(page).last()).toHaveText(name);
  }
}

test.describe('first start', () => {
  test('the app starts empty, with the bottom bar on Home, Courses and Settings', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
    await expect(page.getByText('Von K.A. zu Guru')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Add your first course' })).toBeVisible();
    await expect(page.getByText('Your exam dates appear here.')).toBeVisible();
    await expect(page.getByText('Your weakest topics appear here once you have practised.')).toBeVisible();
    await expect(nav(page).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');

    await nav(page).getByRole('link', { name: 'Courses' }).click();
    await expect(page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No courses yet' })).toBeVisible();
    await expect(nav(page).getByRole('link', { name: 'Courses' })).toHaveAttribute('aria-current', 'page');

    await nav(page).getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await expect(page.getByText('Mini PC, connected')).toBeVisible();
    await expect(page.getByText(/Storage on this (phone|tablet|device)/)).toBeVisible();
    await expect(page.getByText(/\d+(\.\d)? MB/)).toBeVisible();
  });

  test('screens other than Home, Courses and Settings have a back button instead of the bottom bar', async ({ page }) => {
    await page.goto('/courses/new');
    await expect(nav(page)).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to courses' }).click();
    await expect(page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible();
  });
});

test.describe('C1 courses', () => {
  test('adds a course from Home and lists it under Courses', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Add course' }).click();
    await page.getByRole('button', { name: 'Add course' }).click();
    await expect(page.getByText('Enter a name for the course.')).toBeVisible();
    await expect(page.getByLabel('Name')).toBeFocused();

    await page.getByLabel('Name').fill('Introduction to LLMs');
    await page.getByLabel('Language of the exercises').selectOption('English');
    await page.getByRole('button', { name: 'Add course' }).click();
    await expect(page.getByRole('heading', { name: 'Introduction to LLMs', level: 1 })).toBeVisible();
    await expect(page.getByText('Exam date not set')).toBeVisible();
    await expect(page.getByText('Possible as soon as there is material.')).toBeVisible();

    await page.getByRole('link', { name: 'Back to courses' }).click();
    const row = page.getByRole('listitem').filter({ hasText: 'Introduction to LLMs' });
    await expect(row).toContainText('No topics yet');
    await expect(row).toContainText('0 exercises due today');
    await expect(page.getByText('Due today', { exact: true })).toBeVisible();

    await nav(page).getByRole('link', { name: 'Home' }).click();
    await expect(page.getByText('exercises due')).toBeVisible();
    await expect(page.getByText('Von K.A. zu Guru')).toHaveCount(0);
  });

  test('renames a course, sets its exam date and shows the days left on Home', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-15T10:00:00'));
    await addCourse(page, 'Ethics');
    await addCourse(page, 'Networks', '2027-01-10');

    await page.goto('/');
    const exams = page.getByRole('region', { name: 'Exams' });
    await exams.getByRole('link', { name: 'Set exam date for Ethics' }).click();
    await page.getByLabel('Name').fill('Ethics in computer science');
    await page.getByLabel('Exam date, optional').fill('2027-02-02');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: 'Ethics in computer science', level: 1 })).toBeVisible();
    await expect(page.getByText('Exam on 2 Feb 2027')).toBeVisible();

    await page.goto('/');
    await expect(exams.getByText('Days left', { exact: true })).toBeVisible();
    // Nearest exam first
    await expect(exams.getByRole('listitem')).toHaveText([
      /Networks.*Sun, 10 Jan 2027.*26 days left/,
      /Ethics in computer science.*Tue, 2 Feb 2027.*49 days left/,
    ]);
  });

  test('archives a course and brings it back', async ({ page }) => {
    await addCourse(page, 'Old course', '2027-01-20');
    await addCourse(page, 'Current course');
    await page.goto('/courses');
    await page.getByRole('link', { name: /Old course/ }).click();
    await page.getByRole('link', { name: 'Edit Old course' }).click();
    await page.getByRole('button', { name: 'Archive course' }).click();
    await expect(page.getByRole('button', { name: 'Bring back from archive' })).toBeVisible();

    await page.goto('/courses');
    const archived = page.locator('details.archived');
    await expect(archived.getByText('Archived (1)')).toBeVisible();
    await expect(page.getByRole('link', { name: /Old course/ })).toBeHidden();
    await archived.getByText('Archived (1)').click();
    await expect(page.getByRole('link', { name: /Old course/ })).toBeVisible();

    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Exams' })).not.toContainText('Old course');

    await page.goto('/courses');
    await archived.getByText('Archived (1)').click();
    await page.getByRole('link', { name: /Old course/ }).click();
    await expect(page.getByText('Exam on 20 Jan 2027 · Archived')).toBeVisible();
    await page.getByRole('link', { name: 'Edit Old course' }).click();
    await page.getByRole('button', { name: 'Bring back from archive' }).click();
    await expect(page.getByRole('button', { name: 'Archive course' })).toBeVisible();
    await page.goto('/courses');
    await expect(page.locator('details.archived')).toHaveCount(0);
  });

  test('deletes a course only after confirming', async ({ page }) => {
    await addCourse(page, 'To delete');
    await addTopics(page, ['Topic 1']);
    await page.getByRole('link', { name: 'Back to the course' }).click();
    await page.getByRole('link', { name: 'Edit To delete' }).click();

    await page.getByRole('button', { name: 'Delete course' }).click();
    const sheet = page.getByRole('dialog', { name: 'Delete To delete?' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Keep course' })).toBeFocused();
    await sheet.getByRole('button', { name: 'Keep course' }).click();
    await expect(sheet).toBeHidden();

    await page.getByRole('button', { name: 'Delete course' }).click();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await page.getByRole('button', { name: 'Delete course' }).click();
    await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No courses yet' })).toBeVisible();
  });
});

test.describe('C4 topics', () => {
  test.beforeEach(async ({ page }) => {
    await addCourse(page, 'Ethics');
    await addTopics(page, ['Topic 1', 'Topic 2', 'Topic 3']);
  });

  test('adds, renames and reorders topics', async ({ page }) => {
    await page.getByLabel('New topic').fill('topic 1');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('This topic already exists.')).toBeVisible();
    await page.getByLabel('New topic').fill('');

    await expect(page.getByRole('button', { name: 'Move Topic 1 up' })).toBeDisabled();
    await page.getByRole('button', { name: 'Move Topic 3 up' }).click();
    await expect(topicItems(page)).toHaveText(['Topic 1', 'Topic 3', 'Topic 2']);

    await page.getByRole('button', { name: 'Rename Topic 2' }).click();
    await page.getByLabel('New name for Topic 2').fill('Fairness and bias');
    await page.getByLabel('New name for Topic 2').press('Enter');
    await expect(topicItems(page)).toHaveText(['Topic 1', 'Topic 3', 'Fairness and bias']);

    // Escape cancels a rename.
    await page.getByRole('button', { name: 'Rename Topic 1' }).click();
    await page.getByLabel('New name for Topic 1').fill('Something else');
    await page.getByLabel('New name for Topic 1').press('Escape');
    await expect(topicItems(page)).toHaveText(['Topic 1', 'Topic 3', 'Fairness and bias']);

    // The order is stored: it is the same after a reload and on the course.
    await page.reload();
    await expect(topicItems(page)).toHaveText(['Topic 1', 'Topic 3', 'Fairness and bias']);
    await page.getByRole('link', { name: 'Back to the course' }).click();
    await expect(page.getByText('3 topics')).toBeVisible();
  });

  test('Undo brings a deleted topic back at its place', async ({ page }) => {
    await page.getByRole('button', { name: 'Delete Topic 2' }).click();
    await expect(topicItems(page)).toHaveText(['Topic 1', 'Topic 3']);
    const bar = page.getByRole('status').filter({ hasText: 'Topic 2 deleted' });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Undo deleting Topic 2' })).toBeFocused();
    await bar.getByRole('button', { name: 'Undo deleting Topic 2' }).click();
    await expect(topicItems(page)).toHaveText(['Topic 1', 'Topic 2', 'Topic 3']);
    await expect(bar).toBeHidden();
  });
});

test('the Undo bar disappears after 10 seconds and the topic stays deleted', async ({ page }) => {
  await page.clock.install();
  await addCourse(page, 'Ethics');
  await addTopics(page, ['Topic 1', 'Topic 2']);

  await page.getByRole('button', { name: 'Delete Topic 2' }).click();
  const bar = page.getByText('Topic 2 deleted');
  await expect(bar).toBeVisible();
  await page.clock.runFor(9_000);
  await expect(bar).toBeVisible();
  await page.clock.runFor(1_100);
  await expect(bar).toBeHidden();
  await page.reload();
  await expect(topicItems(page)).toHaveText(['Topic 1']);
});

test('buttons explain why they cannot be used yet', async ({ page }) => {
  await addCourse(page, 'Ethics');
  await page.getByRole('button', { name: 'Add material' }).click();
  await expect(page.getByRole('heading', { name: 'Add material', level: 1 })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: 'Notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Ethics notes') });
  await page.getByRole('button', { name: 'Add to course' }).click();
  // Without exercises, Practise says how to get some.
  await page.getByRole('button', { name: 'Practise', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Practise', exact: true })).toHaveAccessibleDescription(/No exercises yet/);
  await page.getByRole('button', { name: 'Mock exams' }).click();
  await expect(page.getByRole('link', { name: 'Create mock exam' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ask about this course' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create', exact: true })).toBeVisible();
});

test('A9: the Ask bar floats at the bottom without a band, and the course scrolls under it', async ({ page }) => {
  await addCourse(page, 'Ethics');
  await addTopics(page, Array.from({ length: 12 }, (_, i) => `Topic ${i + 1}`));
  await page.getByRole('link', { name: 'Back to the course' }).click();
  await page.getByRole('button', { name: 'Add material' }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: 'Notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Ethics notes') });
  await page.getByRole('button', { name: 'Add to course' }).click();
  await page.getByRole('button', { name: 'Topics', exact: true }).click();

  const ask = page.getByRole('link', { name: 'Ask about this course' });
  const footer = page.locator('footer', { has: ask });
  const topics = page.getByRole('list').filter({ has: page.getByText('Topic 12', { exact: true }) });
  const editTopics = page.getByRole('link', { name: 'Edit topics' });

  // At the top of a course longer than the screen, the bar is already in reach and the list runs on under it.
  await expect(topics.getByRole('listitem')).toHaveCount(12);
  await expect(editTopics).not.toBeInViewport();
  await expect(ask).toBeInViewport();
  const list = (await topics.boundingBox())!;
  expect(list.y + list.height).toBeGreaterThan((await footer.boundingBox())!.y);

  // No band and no line: behind the bar the footer fades from nothing into the page colour.
  await expect(footer).toHaveCSS('border-top-style', 'none');
  await expect(footer).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(footer).toHaveCSS('background-image', /^linear-gradient\(rgba\(0, 0, 0, 0\).*rgb\(0, 0, 0\)/);

  // At the end of the course, the last button sits above the bar, never under it.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(editTopics).toBeInViewport();
  const button = (await editTopics.boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual((await ask.boundingBox())!.y);
});


test.describe('dark theme', () => {
  test.use({ colorScheme: 'light' });

  test('stays dark when the device is set to light', async ({ page }) => {
    await page.goto('/');
    const look = await page.evaluate(() => ({
      background: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(document.body).color,
      scheme: getComputedStyle(document.documentElement).colorScheme,
    }));
    expect(look).toEqual({ background: 'rgb(0, 0, 0)', text: 'rgb(230, 235, 245)', scheme: 'dark' });
  });
});

test('installable: manifest with the KAzuGuru icons', async ({ page, request }) => {
  await page.goto('/');
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifest = await (await request.get(manifestHref!)).json();
  expect(manifest).toMatchObject({ name: 'KAzuGuru', display: 'standalone', start_url: '/', background_color: '#000000' });
  const purposes = manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`);
  expect(purposes).toEqual(['192x192 any', '512x512 any', '192x192 maskable', '512x512 maskable']);

  const icons = [
    ...manifest.icons.map((i: { src: string }) => i.src),
    await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'),
    '/icons/icon.svg',
    '/icons/icon-32.png',
  ];
  for (const src of icons) {
    const response = await request.get(src);
    expect(response.status(), src).toBe(200);
    expect(response.headers()['content-type'], src).toMatch(/^image\//);
  }
});
