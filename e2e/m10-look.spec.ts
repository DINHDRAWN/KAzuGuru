/** Milestone 10: look and customisation (SPEC C6, V1–V3; DESIGN.md). Test data lives only here. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { devices, type Browser, type Page } from '@playwright/test';
import { createTestAccount, expect, logIn, query, test } from './fixtures.ts';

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

/** A phone and a laptop: two browsers with their own storage, as in the milestone 2 check. */
async function device(browser: Browser, kind: 'phone' | 'laptop') {
  const options = kind === 'phone' ? devices['Pixel 7'] : { viewport: { width: 1280, height: 800 } };
  const { defaultBrowserType: _ignored, ...rest } = options as typeof options & { defaultBrowserType?: string };
  const context = await browser.newContext({ ...rest, baseURL: 'http://localhost:3100' });
  return { context, page: await context.newPage() };
}

/** The tile of a course row on Courses: its colour as computed, and its icon as drawn. */
async function tileOf(page: Page, course: string) {
  const tile = page.getByRole('link', { name: new RegExp(course) }).locator('.course-tile');
  return {
    background: await tile.evaluate((el) => getComputedStyle(el).backgroundColor),
    drawing: await tile.locator('svg').innerHTML(),
  };
}

test('M10 done when: a course icon and colour chosen on the phone appear on the laptop', async ({ browser }) => {
  test.setTimeout(120_000);
  const account = await createTestAccount();
  const phone = await device(browser, 'phone');
  const laptop = await device(browser, 'laptop');
  await logIn(phone.page, account);
  await logIn(laptop.page, account);
  await laptop.page.goto('/courses');
  await expect(laptop.page.getByRole('heading', { name: 'No courses yet' })).toBeVisible();

  // On the phone: Add course, then the icon and colour picker; the form keeps the name meanwhile.
  await phone.page.goto('/courses/new');
  await phone.page.getByLabel('Name').fill('Distributed Systems');
  await expect(phone.page.getByRole('link', { name: 'Icon and colour Book, blue' })).toBeVisible();
  await phone.page.getByRole('link', { name: /Icon and colour/ }).click();
  await expect(phone.page.getByRole('heading', { name: 'Icon and colour', level: 1 })).toBeVisible();
  await expect(phone.page.getByText('Distributed Systems')).toBeVisible();
  await phone.page.getByRole('radio', { name: 'Network' }).check();
  await phone.page.getByRole('radio', { name: 'Teal' }).check();
  await phone.page.getByRole('button', { name: 'Save' }).click();
  await expect(phone.page.getByLabel('Name')).toHaveValue('Distributed Systems');
  await expect(phone.page.getByRole('link', { name: 'Icon and colour Network, teal' })).toBeVisible();
  await phone.page.getByRole('button', { name: 'Add course' }).click();
  await expect(phone.page.getByRole('heading', { name: 'Distributed Systems', level: 1 })).toBeVisible();

  // On the laptop, nothing is pressed: the course arrives with the same icon and colour.
  const teal = await colour(laptop.page, 'var(--course-teal-tile)');
  await expect(laptop.page.getByRole('link', { name: /Distributed Systems/ })).toBeVisible({ timeout: 30_000 });
  const onPhone = await (async () => {
    await phone.page.goto('/courses');
    return tileOf(phone.page, 'Distributed Systems');
  })();
  expect(await tileOf(laptop.page, 'Distributed Systems')).toEqual({ background: teal, drawing: onPhone.drawing });

  // A later change on the phone reaches the laptop too, like a new name.
  await phone.page.goto('/courses');
  await phone.page.getByRole('link', { name: /Distributed Systems/ }).click();
  await phone.page.getByRole('link', { name: 'Edit Distributed Systems' }).click();
  await phone.page.getByRole('link', { name: /Icon and colour/ }).click();
  await phone.page.getByRole('radio', { name: 'Chip' }).check();
  await phone.page.getByRole('radio', { name: 'Pink' }).check();
  await phone.page.getByRole('button', { name: 'Save' }).click();
  await phone.page.getByRole('button', { name: 'Save' }).click();
  await expect(phone.page.getByRole('heading', { name: 'Distributed Systems', level: 1 })).toBeVisible();
  await laptop.page.goto('/courses/');
  await laptop.page.getByRole('link', { name: /Distributed Systems/ }).click();
  await laptop.page.getByRole('link', { name: 'Edit Distributed Systems' }).click();
  await expect(laptop.page.getByRole('link', { name: 'Icon and colour Chip, pink' })).toBeVisible({ timeout: 30_000 });

  await phone.context.close();
  await laptop.context.close();
});

test('M10 done when: courses from before the update get an icon and different colours', async ({ page, account }) => {
  // Written as the server stored courses before milestone 10: without an icon and colour.
  for (const [i, name] of ['Ethics', 'Statistics', 'Networks'].entries()) {
    const created = `2026-12-0${i + 1}T10:00:00.000Z`;
    await query(
      `insert into courses (id, user_id, name, language, exam_date, archived, created_at, updated_at, deleted_at, field_times, seq)
       values ($1, $2, $3, 'material', null, false, $4, $4, null, $5, nextval('change_seq'))`,
      [randomUUID(), account.id, name, created, { name: `${created}#${randomUUID()}` }],
    );
  }
  // The update: migration 008 gives them their looks, once, on the server.
  await query(readFileSync('server/src/db/migrations/008_course_look.sql', 'utf8'));

  await page.goto('/courses');
  await expect(page.getByRole('link', { name: /Networks/ })).toBeVisible({ timeout: 30_000 });
  const book = (await tileOf(page, 'Ethics')).drawing;
  expect(book).toContain('M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z');
  const expected = { Ethics: 'blue', Statistics: 'teal', Networks: 'green' };
  for (const [name, colourName] of Object.entries(expected)) {
    expect(await tileOf(page, name), name).toEqual({ background: await colour(page, `var(--course-${colourName}-tile)`), drawing: book });
  }
  await page.getByRole('link', { name: /Statistics/ }).click();
  await page.getByRole('link', { name: 'Edit Statistics' }).click();
  await expect(page.getByRole('link', { name: 'Icon and colour Book, teal' })).toBeVisible();
});
