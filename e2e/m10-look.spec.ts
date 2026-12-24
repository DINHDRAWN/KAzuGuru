/** Milestone 10: look and customisation (SPEC C6, V1–V3; DESIGN.md). Test data lives only here. */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

/** A colour token as the browser computes it, such as "rgb(26, 35, 64)". */
async function colour(page: Page, value: string): Promise<string> {
  return page.evaluate((v) => {
    const probe = document.createElement('div');
    probe.style.color = v;
    document.body.append(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();
    return computed;
  }, value);
}

test('fields are rows on an exam sheet: a tap anywhere on a row selects it, a date reads in words, an error marks the row', async ({ page }) => {
  await page.goto('/courses/new');
  const name = page.getByLabel('Name');
  const nameRow = page.locator('.field-row', { has: name });

  // A tap on the margin selects the field, as a tap on its label does; the row shows it is selected.
  await nameRow.locator('.field-row-mark').click();
  await expect(name).toBeFocused();
  await expect(nameRow).toHaveCSS('background-color', await colour(page, 'var(--selected)'));

  // A date or a list lies over its row; the row shows the date in words and the chosen language.
  await page.getByLabel('Exam date, optional').fill('2027-02-02');
  await expect(page.locator('.field-row', { has: page.getByLabel('Exam date, optional') })).toContainText('2 February 2027');
  await page.getByLabel('Language of the exercises').selectOption('en');
  await expect(page.locator('.field-row', { has: page.getByLabel('Language of the exercises') })).toContainText('English');

  // The check and its message are as before; the message is under the value and the row has a red line.
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(name).toHaveAccessibleDescription('Enter a name for the course.');
  await expect(nameRow).toHaveCSS('box-shadow', `${await colour(page, 'var(--correction)')} 3px 0px 0px 0px inset`);

  await name.fill('Distributed Systems');
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name: 'Distributed Systems', level: 1 })).toBeVisible();
  await expect(page.getByText('Exam on 2 Feb 2027')).toBeVisible();
});

async function addCourse(page: Page, name: string, examDate: string) {
  await page.goto('/courses/new');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Exam date, optional').fill(examDate);
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** How far the lowest thing on the page ends above the top of the bottom bar, once scrolled to the end. */
async function clearanceAtEnd(page: Page): Promise<number> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  return page.evaluate(() => {
    let lowest = 0;
    for (const el of document.querySelectorAll('main *')) {
      const box = el.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) lowest = Math.max(lowest, box.bottom);
    }
    return document.querySelector('nav[aria-label="Main"]')!.getBoundingClientRect().top - lowest;
  });
}

test('the bottom bar floats and stays while the page changes, its highlight glides, and every last row scrolls clear of it', async ({ page }) => {
  test.setTimeout(120_000);
  for (let i = 1; i <= 8; i++) await addCourse(page, `Course ${i}`, `2027-0${(i % 9) + 1}-1${i}`);
  await page.goto('/');
  const bar = page.getByRole('navigation', { name: 'Main' });
  await expect(bar).toHaveCSS('position', 'fixed');
  await expect(bar).toHaveCSS('border-radius', '999px');

  // The bar stays mounted when the tab changes, so the highlight glides from Home to Courses.
  await bar.evaluate((nav) => nav.setAttribute('data-test-same', 'yes'));
  const highlight = bar.locator('.bottom-bar-highlight');
  await expect(highlight).toHaveCSS('transition', /transform 0\.32s cubic-bezier\(0\.3, 1\.25, 0\.4, 1\)/);
  await expect(highlight).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  await bar.getByRole('link', { name: 'Courses' }).click();
  await expect(page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible();
  await expect(bar).toHaveAttribute('data-test-same', 'yes');
  await expect(bar.getByRole('link', { name: 'Courses' })).toHaveAttribute('aria-current', 'page');
  // It moves one tab, its own width, to the right.
  const width = (await highlight.boundingBox())!.width;
  await expect
    .poll(async () => {
      const shift = /matrix\(1, 0, 0, 1, ([\d.]+), 0\)/.exec(await highlight.evaluate((el) => getComputedStyle(el).transform))?.[1];
      return Math.abs(Number(shift) - width);
    })
    .toBeLessThan(0.5);
  await expect(page.locator('.tab-page')).toHaveCSS('animation-duration', '0.2s');

  // The last row of each tab can be scrolled clear of the bar, also above a phone's safe area.
  for (const [path, heading] of [['/', 'Home'], ['/courses', 'Courses'], ['/settings', 'Settings']] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    expect(await clearanceAtEnd(page), `${heading}, no safe area`).toBeGreaterThanOrEqual(8);
    await page.addStyleTag({ content: ':root { --safe-bottom: 34px; }' });
    await expect(bar).toHaveCSS('bottom', '46px');
    expect(await clearanceAtEnd(page), `${heading}, 34 px safe area`).toBeGreaterThanOrEqual(8);
  }

  // With reduced motion, the highlight and the page change at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(highlight).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('.tab-page')).toHaveCSS('animation-name', 'none');
});

test('the Ask bar is round on raised, on the course screen and inside the Ask panel', async ({ page }) => {
  await addCourse(page, 'Ethics', '2027-02-02');
  await page.getByRole('button', { name: 'Add material' }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: 'Notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Ethics notes') });
  await page.getByRole('button', { name: 'Add to course' }).click();

  const raised = await colour(page, 'var(--raised)');
  const bar = page.getByRole('link', { name: 'Ask about this course' });
  await expect(bar).toHaveCSS('border-radius', '999px');
  await expect(bar).toHaveCSS('background-color', raised);
  expect((await bar.boundingBox())!.height).toBe(60);
  const send = bar.locator('.ask-bar-send');
  await expect(send).toHaveCSS('border-radius', '999px');
  expect((await send.boundingBox())!.width).toBe(44);

  await bar.click();
  const field = page.getByRole('dialog', { name: 'Ask' }).locator('.ask-bar-input');
  await expect(field).toHaveCSS('border-radius', '999px');
  await expect(field).toHaveCSS('background-color', raised);
  await expect(field.getByRole('button', { name: 'Send question' })).toHaveCSS('border-radius', '999px');
});
