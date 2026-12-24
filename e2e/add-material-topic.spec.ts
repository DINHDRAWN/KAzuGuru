/** C2/C4: a topic that is not there yet can be added on the Add material screen. Test data lives only here. */
import { expect, query, test } from './fixtures.ts';

test('a new topic added on Add material is ticked, saved with the file and listed under Topics', async ({ page, account }) => {
  await page.goto('/courses/new');
  await page.getByLabel('Name').fill('Informatik und Gesellschaft');
  await page.getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { name: 'Informatik und Gesellschaft', level: 1 })).toBeVisible();
  const coursePath = new URL(page.url()).pathname;

  await page.getByRole('button', { name: 'Add material' }).click();
  await expect(page.getByRole('heading', { name: 'Add material', level: 1 })).toBeVisible();
  await expect(page.getByText('The pages are matched to the topics you add here or later.')).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: 'Kap03.txt', mimeType: 'text/plain', buffer: Buffer.from('Kommunikation ist der Austausch von Informationen.') });

  const field = page.getByRole('textbox', { name: 'New topic' });

  // Add a topic, then cancel a second one with Escape.
  await page.getByRole('button', { name: 'New topic' }).click();
  await field.fill('  03 Kommunikation ');
  await field.press('Enter');
  await expect(page.getByRole('button', { name: '03 Kommunikation', pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Whole course', pressed: false })).toBeVisible();
  await expect(field).toBeHidden();
  await expect(page.getByRole('button', { name: 'New topic' })).toBeFocused();

  // The same name again is refused, as on the Topics screen.
  await page.getByRole('button', { name: 'New topic' }).click();
  await field.fill('03 kommunikation');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('This topic already exists.')).toBeVisible();
  await field.press('Escape');
  await expect(field).toBeHidden();

  await page.getByRole('button', { name: 'Add to course' }).click();
  await expect(page.getByRole('button', { name: 'Material', pressed: true })).toBeVisible();

  // The file reaches the server with the new topic.
  await expect
    .poll(async () => {
      const rows = await query<{ topic: string }>(
        `select t.name as topic from materials m join topics t on t.id = any(m.topic_ids)
         where m.user_id = $1 and m.name = 'Kap03.txt'`,
        [account.id],
      );
      return rows.map((r) => r.topic);
    }, { timeout: 20_000 })
    .toEqual(['03 Kommunikation']);

  await page.goto(`${coursePath}/topics`);
  await expect(page.getByRole('list', { name: /Topics of/ }).getByRole('listitem')).toHaveText(['03 Kommunikation']);
});
