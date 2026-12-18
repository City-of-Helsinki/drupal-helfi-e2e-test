import { expect, type Page, test } from '@playwright/test';
import { ReactSearch } from './utils/reactSearch';

const KEYWORD = 'asemakaava';

const getForm = (page: Page) => {
  const form = page.locator('.paatokset-decision-search-form');

  return {
    form,
    input: form.getByLabel('Etsi päätöksiä'),
    button: form.getByRole('button', { name: 'Etsi' }),
    suggestions: form.getByRole('option'),
  };
};

const expectSearched = async (page: Page, keyword: string) => {
  await expect(page).toHaveURL(/\/fi\/asia\?/);
  const search = new ReactSearch(page, '/fi/asia');
  await search.expectParam('s', keyword);
  await search.expectParam('page', '1');
  await search.expectParam('sort', 'relevance');
  await expect(search.input).toHaveValue(keyword);
  expect(await search.getCount()).toBeGreaterThan(0);
};

test.describe('Front page decision search', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/fi');
  });

  test('Searches with the button', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kaupungin päätökset');

    const { input, button } = getForm(page);
    await input.fill(KEYWORD);
    await button.click();
    await expectSearched(page, KEYWORD);
  });

  test('Searches with the enter key', async ({ page }) => {
    const { input } = getForm(page);
    await input.fill(KEYWORD);
    await input.press('Enter');
    await expectSearched(page, KEYWORD);
  });

  test('Requires a keyword', async ({ page }) => {
    const { input, button } = getForm(page);
    await button.click();

    await expect(input).toBeFocused();
    expect(await input.evaluate((element: HTMLInputElement) => element.validity.valueMissing)).toBe(true);
    await expect(page).toHaveURL(/\/fi$/);
  });

  test('Shows suggestions while typing', async ({ page }) => {
    const { input, button, suggestions } = getForm(page);
    const term = 'asemakaav';

    const responsePromise = page.waitForResponse(
      (response) => response.url().includes('/fi/api/v1/paatokset-autocomplete?q='),
      { timeout: 10_000 },
    );
    await input.pressSequentially(term, { delay: 50 });
    expect((await responsePromise).status()).toBe(200);

    const suggestion = suggestions.filter({ hasText: new RegExp(term, 'i') }).first();
    await expect(suggestion).toBeVisible();
    const text = (await suggestion.innerText()).trim();
    await suggestion.click();
    await expect(input).toHaveValue(text);

    await button.click();
    await expectSearched(page, text);
  });

  test('Can be returned to from the results', async ({ page }) => {
    const { input, button } = getForm(page);
    await input.fill(KEYWORD);
    await button.click();
    await expectSearched(page, KEYWORD);

    await page.goBack();
    await expect(page).toHaveURL(/\/fi$/);
    await expect(input).toBeEditable();
  });
});
