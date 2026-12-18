/**
 * Milestone 2, "Done when" (SPEC, Build milestones):
 * - A course created offline on the phone appears on the laptop after reconnecting, exactly once
 *   and without pressing anything.
 * - Of two edits to the same name, the newest wins.
 * - A backup restores into an empty database.
 * - A failed sync and a failed backup appear in Activity.
 *
 * Phone and laptop are two browsers with their own storage, logged in to the same account on the
 * Docker test stack. Nothing is pressed on the laptop while it waits for changes.
 */
import { randomUUID } from 'node:crypto';
import { devices, type Browser, type Page } from '@playwright/test';
import { ADMIN_URL, docker } from '../server/test/stack.ts';
import { createTestAccount, expect, logIn, query, test } from './fixtures.ts';

const BASE = 'http://localhost:3100';

async function device(browser: Browser, kind: 'phone' | 'laptop') {
  const options = kind === 'phone' ? devices['iPhone 15'] : { viewport: { width: 390, height: 844 } };
  const { defaultBrowserType: _ignored, ...rest } = options as typeof options & { defaultBrowserType?: string };
  const context = await browser.newContext({ ...rest, baseURL: BASE });
  return { context, page: await context.newPage() };
}

async function rename(page: Page, from: string, to: string) {
  await page.goto('/courses');
  await page.getByRole('link', { name: new RegExp(from) }).click();
  await page.getByRole('link', { name: `Edit ${from}` }).click();
  await page.getByLabel('Name').fill(to);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: to, level: 1 })).toBeVisible();
}

/** The rows of the course list. */
const courseRows = (page: Page) => page.locator('main ul.card > li');

test('M2 done when: offline course arrives once, newest edit wins, backup restores, failures are logged', async ({ browser }) => {
  test.setTimeout(240_000);
  const account = await createTestAccount();
  const phone = await device(browser, 'phone');
  const laptop = await device(browser, 'laptop');
  await logIn(phone.page, account);
  await logIn(laptop.page, account);
  await laptop.page.goto('/courses');
  await expect(laptop.page.getByRole('heading', { name: 'No courses yet' })).toBeVisible();

  await test.step('a course created offline on the phone…', async () => {
    await phone.context.setOffline(true);
    await phone.page.goto('/courses/new');
    await phone.page.getByLabel('Name').fill('Networks');
    await phone.page.getByRole('button', { name: 'Add course' }).click();
    await phone.page.getByRole('link', { name: 'Add topics' }).click();
    for (const topic of ['Routing', 'Switching']) {
      await phone.page.getByLabel('New topic').fill(topic);
      await phone.page.getByLabel('New topic').press('Enter');
      await expect(phone.page.getByRole('button', { name: `Delete ${topic}` })).toBeVisible();
    }
    await phone.page.getByRole('link', { name: 'Back to the course' }).click();
    await phone.page.getByRole('link', { name: 'Back to courses' }).click();
    await phone.page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
    // Home shows the waiting changes only while the server cannot be reached.
    await expect(phone.page.getByRole('link', { name: /waiting for the server/ })).toBeVisible();
    await expect(laptop.page.getByRole('heading', { name: 'No courses yet' })).toBeVisible();
  });

  await test.step('…appears on the laptop after reconnecting, exactly once, without pressing anything', async () => {
    await phone.context.setOffline(false);
    await expect(laptop.page.getByRole('link', { name: /Networks/ })).toBeVisible({ timeout: 45_000 });
    await expect(laptop.page.getByRole('link', { name: /Networks/ })).toContainText('2 topics');
    await expect(courseRows(laptop.page)).toHaveCount(1);
    await expect(phone.page.getByRole('link', { name: /waiting for the server/ })).toBeHidden();
    const rows = await query<{ count: string }>("select count(*) from courses where user_id = $1 and name = 'Networks'", [account.id]);
    expect(Number(rows[0]!.count)).toBe(1);
  });

  await test.step('of two edits to the same name, the newest wins: the laptop edited later', async () => {
    await phone.context.setOffline(true);
    await rename(phone.page, 'Networks', 'Netze');
    await rename(laptop.page, 'Networks', 'Rechnernetze');
    await phone.context.setOffline(false);
    await phone.page.goto('/courses');
    await expect(phone.page.getByRole('link', { name: /Rechnernetze/ })).toBeVisible({ timeout: 45_000 });
    await laptop.page.goto('/courses');
    await expect(laptop.page.getByRole('link', { name: /Rechnernetze/ })).toBeVisible();
  });

  await test.step('of two edits to the same name, the newest wins: the phone edited later, offline', async () => {
    await phone.context.setOffline(true);
    await rename(laptop.page, 'Rechnernetze', 'Netze');
    await rename(phone.page, 'Rechnernetze', 'Computer networks');
    await phone.context.setOffline(false);
    await laptop.page.goto('/courses');
    await expect(laptop.page.getByRole('link', { name: /Computer networks/ })).toBeVisible({ timeout: 45_000 });
    await phone.page.goto('/courses');
    await expect(phone.page.getByRole('link', { name: /Computer networks/ })).toBeVisible({ timeout: 45_000 });
    const rows = await query<{ name: string }>('select name from courses where user_id = $1', [account.id]);
    expect(rows).toEqual([{ name: 'Computer networks' }]);
  });

  await laptop.page.goto('/settings/activity');
  const log = laptop.page.getByRole('log', { name: 'Activity log' });

  await test.step('a failed sync appears in Activity', async () => {
    const line = log.locator('.terminal-problem', { hasText: 'sync failed: server not reachable' }).first();
    await expect(line).toBeVisible();
    await expect(line).toContainText('iphone');
  });

  await test.step('a failed backup appears in Activity, while it is open', async () => {
    expect(() =>
      docker(['exec', '-T', '-e', 'BACKUP_REPOSITORY=/backups/not-there', 'server', 'npm', 'run', 'backup', '--', 'run']),
    ).toThrow();
    const line = log.locator('.terminal-problem', { hasText: 'backup failed: backup location not reachable' }).last();
    await expect(line).toBeVisible({ timeout: 45_000 });
    await expect(line).toContainText('server');
  });

  await test.step('a backup restores into an empty database', async () => {
    docker(['exec', '-T', 'server', 'npm', 'run', 'backup', '--', 'run']);
    await expect(log.getByText('backup finished').last()).toBeVisible({ timeout: 45_000 });

    const target = `restore_${randomUUID().slice(0, 8)}`;
    docker(['exec', '-T', 'server', 'npm', 'run', 'backup', '--', 'restore', '--database', target]);
    const restoredUrl = ADMIN_URL.replace(/\/kazuguru$/, `/${target}`);
    try {
      for (const sql of [
        'select id, login, password_hash from accounts where id = $1',
        'select id, name, language, exam_date, archived, deleted_at, field_times from courses where user_id = $1 order by id',
        'select id, course_id, name, position, deleted_at from topics where user_id = $1 order by position',
        'select id, event, device_name, detail from activity where user_id = $1 order by seq',
      ]) {
        const original = await query(sql, [account.id]);
        const restored = await query(sql, [account.id], restoredUrl);
        expect(original.length, sql).toBeGreaterThan(0);
        expect(restored, sql).toEqual(original);
      }
    } finally {
      await query(`drop database if exists ${target} with (force)`);
    }
  });

  await phone.context.close();
  await laptop.context.close();
});
