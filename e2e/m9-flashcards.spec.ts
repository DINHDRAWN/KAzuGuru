/** Milestone 9: flashcards made from a summary (E2, S7), practised in flight mode. */
import { courseWithFiles, openAsk } from './ask-helpers.ts';
import { expect, query, test } from './fixtures.ts';
import { makePdf } from './pdf.ts';
import { deckPages } from './summary-deck.ts';

const DECK = 'Slides 2.pdf';

test('a summary becomes flashcards with one tap and they are practised offline; the grades sync later (E2, S7, R2)', async ({ page, context, account }) => {
  test.setTimeout(180_000);
  const courseId = await courseWithFiles(page, 'Language models', [{ name: DECK, buffer: makePdf(deckPages(12)) }]);
  await page.goto(`/courses/${courseId}`);
  await openAsk(page);
  await page.getByRole('button', { name: `All terms and definitions in ${DECK}` }).click();
  await page.getByRole('region', { name: 'Terms and definitions' }).getByRole('link', { name: /12 terms/ }).click({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Terms and definitions', level: 1 })).toBeVisible();

  // Flight mode: no AI and no server needed (S7).
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Practise 12 cards' }).click();
  await expect(page.getByText('1/12', { exact: true })).toBeVisible();
  await expect(page.getByText('Terms and definitions · Tokenization')).toBeVisible();
  const card = page.getByRole('region', { name: 'Flashcard' });
  await expect(card.getByRole('heading', { name: 'Term 1' })).toBeVisible();
  await expect(page.getByText('Say the definition to yourself, then turn the card.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Knew it' })).toHaveCount(0);

  // Turn card: the definition and its source; then the two grades.
  await page.getByRole('button', { name: 'Turn card' }).click();
  await expect(card).toContainText('Term 1 is the idea explained on slide 1 of this deck.');
  await expect(page.getByRole('link', { name: `${DECK}, page 1` })).toBeVisible();
  await expect(page.getByText('“Not yet” shows the card again tomorrow.')).toBeVisible();
  await page.getByRole('button', { name: 'Knew it' }).click();

  await expect(page.getByText('2/12', { exact: true })).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Term 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Turn card' }).click();
  // The source page opens offline, and leads back to the card.
  await page.getByRole('link', { name: `${DECK}, page 2` }).click();
  await expect(page.getByRole('heading', { name: `${DECK}, page 2`, level: 1 })).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'Turn card' }).click();
  await page.getByRole('button', { name: 'Not yet' }).click();
  await expect(page.getByText('3/12', { exact: true })).toBeVisible();

  // Back online, the cards and grades reach the server: "Knew it" 100%, "Not yet" 0%, graded by the user.
  await context.setOffline(false);
  await expect
    .poll(async () => (await query(`select 1 from attempts where user_id = $1`, [account.id])).length, { timeout: 30_000 })
    .toBe(2);
  const attempts = await query<{ prompt: string; self_score: number; max_points: number; grading_status: string }>(
    `select e.prompt, a.self_score, a.max_points, a.grading_status from attempts a join exercises e on e.id = a.exercise_id
      where a.user_id = $1 order by a.created_at`,
    [account.id],
  );
  expect(attempts).toEqual([
    { prompt: 'Term 1', self_score: 1, max_points: 1, grading_status: 'self_graded' },
    { prompt: 'Term 2', self_score: 0, max_points: 1, grading_status: 'self_graded' },
  ]);
  const sets = await query<{ from_summary_id: string; status: string }>(`select from_summary_id, status from exercise_sets where user_id = $1`, [account.id]);
  expect(sets).toHaveLength(1);
  expect(sets[0]!.status).toBe('done');
  const cards = await query(`select 1 from exercises where user_id = $1 and type = 'flashcard'`, [account.id]);
  expect(cards).toHaveLength(12);
  expect(await query(`select 1 from jobs where user_id = $1 and kind = 'create_set'`, [account.id])).toHaveLength(0);

  // A second tap starts a new round, cards never tried first, and does not make the cards twice.
  await page.goto(`/courses/${courseId}/saved`);
  await page.getByRole('link', { name: /Terms and definitions/ }).click();
  await page.getByRole('button', { name: 'Practise 12 cards' }).click();
  await expect(page.getByText('1/12', { exact: true })).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Term 3' })).toBeVisible();
  expect(await query(`select 1 from exercises where user_id = $1`, [account.id])).toHaveLength(12);
});
