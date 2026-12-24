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
