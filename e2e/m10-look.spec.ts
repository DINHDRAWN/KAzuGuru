/** Milestone 10: look and customisation (SPEC C6, V1–V3; DESIGN.md). Test data lives only here. */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { devices, type Browser, type Page } from '@playwright/test';
import { ASK_FILE, askCoursePages } from './ask-course.ts';
import { courseWithFiles, openAsk } from './ask-helpers.ts';
import { createTestAccount, expect, logIn, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';
import { deckPages } from './summary-deck.ts';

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

/**
 * What is wrong with the look of the screen shown (V1, milestone 10): every text measured against
 * what lies behind it, as WCAG computes contrast (4.5:1 for all text here), and anything that is
 * cut off or sticks out at the side. Disabled controls and text hidden under the bar are left out.
 */
async function lookProblems(page: Page): Promise<string[]> {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  return page.evaluate(() => {
    const problems: string[] = [];
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').trim().replace(/\s+/g, '.')} "${(el.textContent ?? '').trim().slice(0, 40)}"`;
    const rgba = (value: string): number[] | null => {
      const m = /rgba?\(([^)]+)\)/.exec(value);
      if (!m) return null;
      const [r, g, b, a = 1] = m[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
      return [r!, g!, b!, a];
    };
    const over = (top: number[], below: number[]) => [0, 1, 2].map((i) => top[i]! * top[3]! + below[i]! * (1 - top[3]!)).concat(1);
    const luminance = (c: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!);
    };
    const contrast = (a: number[], b: number[]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    const scrollsSideways = (el: Element) => {
      for (let n = el.parentElement; n; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
      return false;
    };
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width) problems.push(`the page is ${document.documentElement.scrollWidth} px wide`);
    const canvas = rgba(getComputedStyle(document.documentElement).backgroundColor)!;

    for (const el of document.querySelectorAll('body *')) {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || box.width <= 1 || box.height <= 1) continue;
      if (el.closest('svg, .visually-hidden') || /^(INPUT|SELECT|TEXTAREA|OPTION)$/.test(el.tagName)) continue;

      if (/hidden|clip/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1) problems.push(`cut off at the side: ${name(el)}`);
      if (/hidden|clip/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) problems.push(`cut off below: ${name(el)}`);
      if (box.right > width + 0.5 && style.position !== 'fixed' && !scrollsSideways(el)) problems.push(`sticks out at the side: ${name(el)}`);

      const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== '');
      if (!hasText || el.closest('button:disabled, [aria-disabled="true"]')) continue;
      let faded = false;
      for (let n: Element | null = el; n; n = n.parentElement) if (Number(getComputedStyle(n).opacity) < 1) faded = true;
      if (faded) continue;
      const stack = document.elementsFromPoint(Math.min(box.left + box.width / 2, width - 1), box.top + box.height / 2);
      const at = stack.indexOf(el);
      if (at < 0) continue;
      // Under something that is not part of it, such as the bottom bar: it cannot be seen there.
      if (stack.slice(0, at).some((n) => !el.contains(n) && (rgba(getComputedStyle(n).backgroundColor)?.[3] ?? 0) >= 1)) continue;
      let behind = canvas;
      for (const n of stack.slice(at).reverse()) {
        const background = rgba(getComputedStyle(n).backgroundColor);
        if (background && background[3]! > 0) behind = over(background, behind);
      }
      const ratio = contrast(over(rgba(style.color)!, behind), behind);
      if (ratio < 4.5) problems.push(`contrast ${ratio.toFixed(2)}: ${name(el)}`);
    }
    return problems;
  });
}

/** A course with one topic, the statistics script and three multiple choice exercises, practised: one right, two wrong. */
async function practisedCourse(page: Page): Promise<string> {
  await addCourse(page, 'Statistics', '2027-02-02');
  const courseId = new URL(page.url()).pathname.split('/')[2]!;
  await page.goto(`/courses/${courseId}/topics`);
  await page.getByLabel('New topic').fill('Descriptive statistics');
  await page.getByLabel('New topic').press('Enter');
  await expect(page.getByRole('button', { name: 'Delete Descriptive statistics' })).toBeVisible();
  await page.goto(`/courses/${courseId}/material/new`);
  await page.locator('input[type="file"]').setInputFiles({ name: ASK_FILE, mimeType: 'application/pdf', buffer: makePdf(askCoursePages()) });
  await page.getByRole('button', { name: 'Add to course' }).click();
  await expect(page.getByRole('list', { name: 'Files' }).getByRole('listitem')).toContainText(/\d+ pages/, { timeout: 120_000 });
  await page.goto(`/courses/${courseId}/create`);
  await page.getByRole('button', { name: 'Open text', exact: true }).click();
  for (let i = 10; i > 3; i--) await page.getByRole('button', { name: 'Fewer' }).click();
  await page.getByRole('button', { name: 'Create 3 exercises' }).click();
  await expect(page.getByRole('heading', { name: '3 exercises are ready' })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Practise the 3' }).click();
  for (const right of [true, false, false]) {
    await page.getByRole('group', { name: 'Answers' }).getByRole('button').nth(right ? 0 : 1).click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: /^(Next exercise|Finish)$/ }).click();
  }
  await expect(page.getByRole('heading', { name: 'Practice done' })).toBeVisible();
  return courseId;
}

const COMBINATIONS = ['blue', 'teal', 'violet', 'grey'].flatMap((color) =>
  ['black', 'dark-blue'].flatMap((background) => ['normal', 'large'].map((text) => ({ color, background, text }))),
);

// One test and one course for all 16 choices, so that it does not slow the shared test server for the others.
test('M10 done when: every app colour with both backgrounds and both text sizes passes the 4.5:1 contrast check and cuts nothing off at 360 px', async ({ page }) => {
  test.setTimeout(300_000);
  const courseId = await practisedCourse(page);
  // 360 px wide; tall, so that every row of a screen is in view at once.
  await page.setViewportSize({ width: 360, height: 2400 });
  const screens: [string, string, ((p: Page) => Promise<void>)?][] = [
    ['Home', '/'],
    ['Courses', '/courses'],
    ['course, topics', `/courses/${courseId}`],
    ['course, exercises', `/courses/${courseId}?tab=sets`],
    ['course, material', `/courses/${courseId}?tab=material`],
    ['add course, with an error', '/courses/new', (p) => p.getByRole('button', { name: 'Add course' }).click()],
    ['icon and colour', `/courses/${courseId}/edit/look`],
    ['create', `/courses/${courseId}/create`],
    ['settings', '/settings'],
    ['appearance', '/settings/appearance'],
    [
      'a practised exercise',
      `/courses/${courseId}/practice`,
      async (p) => {
        // A new round each time: the one before was left at its first result.
        await p.evaluate(() => Object.keys(localStorage).forEach((k) => k.startsWith('kazuguru-practice:') && localStorage.removeItem(k)));
        await p.reload();
        await p.getByRole('group', { name: 'Answers' }).getByRole('button').nth(1).click();
        await p.getByRole('button', { name: 'Check answer' }).click();
        await expect(p.getByRole('heading', { name: 'Not quite' })).toBeVisible();
      },
    ],
  ];
  for (const { color, background, text } of COMBINATIONS) {
    await page.evaluate((look) => localStorage.setItem('kazuguru-appearance', JSON.stringify(look)), { color, background, text });
    for (const [title, path, then] of screens) {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      await then?.(page);
      // The stored choice is on the root element when the screen is drawn.
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-text'))).toBe(text === 'large' ? 'large' : null);
      expect(await lookProblems(page), `${title}: ${color}, ${background}, ${text}`).toEqual([]);
    }
  }
});

test('V1, V2: a choice on Appearance shows at once, is set before the app draws after a restart, and stays on this device', async ({ page, browser, account }) => {
  await page.goto('/settings');
  await page.getByRole('link', { name: 'Appearance' }).click();
  await expect(page.getByRole('heading', { name: 'Appearance', level: 1 })).toBeVisible();
  const root = page.locator('html');
  await expect(page.getByRole('radio', { name: 'Blue', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Red' })).toHaveCount(0);

  // At once: the attributes change, and with them the preview and everything else.
  const before = await colour(page, 'var(--primary)');
  await page.getByRole('radio', { name: 'Teal' }).check();
  await page.getByRole('radio', { name: 'Dark blue' }).check();
  await page.getByRole('radio', { name: 'Large' }).check();
  await expect(root).toHaveAttribute('data-color', 'teal');
  await expect(root).toHaveAttribute('data-background', 'dark-blue');
  await expect(root).toHaveAttribute('data-text', 'large');
  expect(await colour(page, 'var(--primary)')).not.toBe(before);
  await expect(page.locator('.appearance-preview-button')).toHaveCSS('background-color', await colour(page, 'var(--primary)'));
  await expect(root).toHaveCSS('font-size', '19.04px');

  // After a restart, the root element has them before the app's own code runs and draws.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.getElementById('root')) return;
      (window as unknown as { seen: string | null }).seen = [
        document.documentElement.getAttribute('data-color'),
        document.documentElement.getAttribute('data-background'),
        document.documentElement.getAttribute('data-text'),
      ].join(' ');
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Appearance', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { seen: string }).seen)).toBe('teal dark-blue large');
  await expect(page.getByRole('radio', { name: 'Teal' })).toBeChecked();

  // Only this device: the same account on another one keeps blue, black and normal.
  const other = await browser.newContext({ baseURL: 'http://localhost:3100', viewport: { width: 390, height: 844 } });
  const laptop = await other.newPage();
  await logIn(laptop, account);
  await expect(laptop.locator('html')).not.toHaveAttribute('data-color');
  await expect(laptop.locator('html')).not.toHaveAttribute('data-text');
  await other.close();

  // The PDF export ignores the choice: printed, the text keeps its normal size.
  await page.emulateMedia({ media: 'print' });
  await expect(root).toHaveCSS('font-size', '16px');
  await page.emulateMedia({ media: 'screen' });
  await expect(root).toHaveCSS('font-size', '19.04px');
});

test('a flashcard turns over like paper; its back cannot be reached before, and with reduced motion it turns at once', async ({ page }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithFiles(page, 'Language models', [{ name: 'Slides 2.pdf', buffer: makePdf(deckPages(3)) }]);
  await page.goto(`/courses/${courseId}`);
  await openAsk(page);
  await page.getByRole('button', { name: 'All terms and definitions in Slides 2.pdf' }).click();
  await page.getByRole('region', { name: 'Terms and definitions' }).getByRole('link', { name: /3 terms/ }).click({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Practise 3 cards' }).click();

  const card = page.getByRole('region', { name: 'Flashcard' });
  const turning = card.locator('.flashcard-card');
  const turned = () => turning.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m11);
  await expect(card.getByRole('heading', { name: 'Term 1' })).toBeVisible();
  // Before it is turned, the definition is not there at all, so a screen reader cannot reach it.
  await expect(card).not.toContainText('explained on slide 1');
  await expect(turning).toHaveCSS('transition', /transform 0\.4s/);
  expect(await turned()).toBe(1);

  // Around its vertical axis: half a circle, after which the back reads the right way round.
  await page.getByRole('button', { name: 'Turn card' }).click();
  await expect(card).toContainText('Term 1 is the idea explained on slide 1 of this deck.');
  await expect.poll(turned).toBeCloseTo(-1, 5);
  await expect(card.getByRole('heading')).toHaveCount(1);
  await expect(card.locator('.flashcard-back')).toBeVisible();

  // The next card starts with its front; with reduced motion it turns without the flip.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Knew it' }).click();
  await expect(card.getByRole('heading', { name: 'Term 2' })).toBeVisible();
  expect(await turned()).toBe(1);
  await expect(turning).toHaveCSS('transition-duration', '0s');
  await page.getByRole('button', { name: 'Turn card' }).click();
  expect(await turned()).toBeCloseTo(-1, 5);
  await expect(card).toContainText('Term 2 is the idea explained on slide 2 of this deck.');
});
