/** Milestone 2: login (G1–G5), the activity log screen (L7), export and account deletion. */
import { readFile } from 'node:fs/promises';
import { hashPassword } from '../server/src/auth/password.ts';
import type { Page } from '@playwright/test';
import { createTestAccount, expect, logIn, query, test } from './fixtures.ts';

/** Adds a course by moving through the app, which works offline once the app is installed. */
async function addCourseInApp(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Courses' }).click();
  await page.getByRole('link', { name: /^(\+ )?Add( course)?$/ }).first().click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Courses in the app's database on this device. */
function localCourseCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('kazuguru');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('courses')) return resolve(0);
          const count = db.transaction('courses').objectStore('courses').count();
          count.onsuccess = () => resolve(count.result);
          count.onerror = () => reject(count.error);
        };
      }),
  );
}

test.describe('log in', () => {
  test('a wrong password shows the error and the hint, and is logged (G1, L2)', async ({ browser }) => {
    const account = await createTestAccount();
    const context = await browser.newContext({ baseURL: 'http://localhost:3100', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'KAzuGuru' })).toBeVisible();
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Enter your login and password.');

    await page.getByLabel('Login', { exact: true }).fill(account.login);
    await page.getByLabel('Password', { exact: true }).fill('not the password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Wrong login or password');
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Forgotten? Set a new password on your mini PC.')).toBeVisible();

    await logIn(page, account);
    await page.goto('/settings/activity');
    const log = page.getByRole('log', { name: 'Activity log' });
    await expect(log.locator('.terminal-problem', { hasText: 'wrong password' })).toContainText('laptop');
    await expect(log.getByText('logged in')).toBeVisible();
    await context.close();
  });

  test('stays logged in after closing the app (G2)', async ({ page }) => {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  });
});

test('a new password set while offline: the app stays usable, then asks to log in and sends the waiting change (G3)', async ({
  page,
  context,
  account,
}) => {
  await context.setOffline(true);
  await addCourseInApp(page, 'Written while offline');

  // What the command on the mini PC does: a new password, and every device logged out.
  const newPassword = 'a completely new password';
  await query('update accounts set password_hash = $2, password_set_at = now() where id = $1', [account.id, await hashPassword(newPassword)]);
  await query('update devices set session_hash = null where user_id = $1', [account.id]);

  // Still offline: the app stays usable.
  await page.getByRole('link', { name: 'Back to courses' }).click();
  await expect(page.getByRole('link', { name: /Written while offline/ })).toBeVisible();

  // Back online, the server asks for the new password; the waiting change is kept and sent.
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Log in again. The changes on this device are kept and sent after logging in.')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByLabel('Login', { exact: true })).toHaveValue(account.login);
  await page.getByLabel('Password', { exact: true }).fill(newPassword);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible();
  await expect
    .poll(async () => (await query('select name from courses where user_id = $1', [account.id])).map((r) => r.name))
    .toEqual(['Written while offline']);
});

test('logging out warns about waiting changes and removes the data from the device (G5)', async ({ page, context, account }) => {
  await context.setOffline(true);
  await addCourseInApp(page, 'Not sent yet');
  await page.getByRole('link', { name: 'Back to courses' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  const sheet = page.getByRole('dialog', { name: /Log out with \d+ changes? not sent\?/ });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Stay logged in' })).toBeFocused();
  await sheet.getByRole('button', { name: 'Stay logged in' }).click();

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => (await query('select name from courses where user_id = $1', [account.id])).length).toBe(1);
  await expect(page.getByText('Mini PC, connected')).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('dialog', { name: 'Log out?' }).getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  expect(await localCourseCount(page)).toBe(0);

  // The data is still on the server: it comes back after logging in.
  await logIn(page, account);
  await page.goto('/courses');
  await expect(page.getByRole('link', { name: /Not sent yet/ })).toBeVisible();
});

test('Activity shows new entries while it is open, newest at the bottom (L7)', async ({ page, browser, account }) => {
  await page.goto('/settings');
  await page.getByRole('link', { name: 'Activity' }).click();
  const log = page.getByRole('log', { name: 'Activity log' });
  await expect(log.getByText(/^# \d{4}-\d\d-\d\d$/).first()).toBeVisible();

  const other = await browser.newContext({ baseURL: 'http://localhost:3100', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)' });
  const phone = await other.newPage();
  await logIn(phone, account);
  // Server events of tests running alongside (backups) may appear too; the phone's login must
  // show up while the log is open, below the laptop's earlier login.
  const lines = log.locator('.terminal-line');
  const phoneLogin = lines.filter({ hasText: 'iphone' }).filter({ hasText: 'logged in' });
  await expect(phoneLogin).toBeVisible();
  const texts = await lines.allTextContents();
  const laptopAt = texts.findIndex((t) => t.includes('laptop') && t.includes('logged in'));
  const phoneAt = texts.findIndex((t) => t.includes('iphone') && t.includes('logged in'));
  expect(laptopAt).toBeGreaterThanOrEqual(0);
  expect(phoneAt).toBeGreaterThan(laptopAt);
  await other.close();
});

test('exports all data as a file, and logs the export (SPEC Privacy, L2)', async ({ page }) => {
  await page.goto('/courses/new');
  await page.getByLabel('Name').fill('Exported course');
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name: 'Exported course', level: 1 })).toBeVisible();
  await page.goto('/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^kazuguru-export-\d{4}-\d\d-\d\d\.json$/);
  const data = JSON.parse(await readFile((await file.path())!, 'utf8'));
  expect(data.courses.map((c: { name: string }) => c.name)).toEqual(['Exported course']);
  await page.goto('/settings/activity');
  await expect(page.getByRole('log').getByText('data exported')).toBeVisible();
});

test('deletes the account and all data after typing the login name', async ({ page, account }) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Delete your account and all data?' });
  const confirm = sheet.getByRole('button', { name: 'Delete everything' });
  await expect(confirm).toBeDisabled();
  await sheet.getByLabel('Type your login name to confirm').fill('someone else');
  await expect(confirm).toBeDisabled();
  await sheet.getByLabel('Type your login name to confirm').fill(account.login);
  await confirm.click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  expect(await query('select id from accounts where id = $1', [account.id])).toEqual([]);
});
