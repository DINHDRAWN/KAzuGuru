import { randomUUID } from 'node:crypto';
import { test as base, expect, type Page } from '@playwright/test';
import pg from 'pg';
import { hashPassword } from '../server/src/auth/password.ts';
import { ADMIN_URL } from '../server/test/stack.ts';

export interface TestAccount {
  id: string;
  login: string;
  password: string;
}

/**
 * An account of its own for each test, so tests running side by side never see each other's
 * courses. (The product has a single account, made on the mini PC; this is test data only.)
 */
export async function createTestAccount(): Promise<TestAccount> {
  const account = { id: randomUUID(), login: `test-${randomUUID().slice(0, 8)}`, password: `pw-${randomUUID()}` };
  const db = new pg.Client({ connectionString: ADMIN_URL });
  await db.connect();
  await db.query('insert into accounts (id, login, password_hash, password_set_at) values ($1, $2, $3, now())', [
    account.id,
    account.login,
    await hashPassword(account.password),
  ]);
  await db.end();
  return account;
}

export async function query<T extends pg.QueryResultRow>(sql: string, params: unknown[] = [], url = ADMIN_URL): Promise<T[]> {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.end();
  }
}

export async function logIn(page: Page, account: TestAccount, url = '/') {
  await page.goto(url);
  await page.getByLabel('Login', { exact: true }).fill(account.login);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
}

/** `page` is logged in to a fresh, empty account. */
export const test = base.extend<{ account: TestAccount }>({
  account: async ({}, use) => use(await createTestAccount()),
  page: async ({ page, account }, use) => {
    await logIn(page, account);
    await use(page);
  },
});

export { expect };
