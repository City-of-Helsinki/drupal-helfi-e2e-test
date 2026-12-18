import { expect, test } from '@playwright/test';
import { ReactSearch } from './utils/reactSearch';

const PATH = '/fi/paattajat/etsi-paattajia';
const KEYWORD = 'päällikkö';

test.describe('Policymaker search', () => {
  let search: ReactSearch;
  let total: number;

  test.beforeEach(async ({ page }) => {
    search = new ReactSearch(page, PATH);
    await search.open();
    total = await search.getCount();
    expect(total).toBeGreaterThan(0);
  });

  test('Searches with a keyword', async () => {
    await search.input.fill('kaupunginhallitus');
    await search.submit();
    await search.expectParam('s', 'kaupunginhallitus');

    const count = await search.getCount();
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(total);
    await expect(search.cardLinks.filter({ hasText: /kaupunginhallitus/i }).first()).toBeVisible();
  });

  test('Shows suggestions while typing', async () => {
    const term = 'kaupungin';
    await search.input.pressSequentially(term, { delay: 50 });

    const suggestion = search.suggestions.filter({ hasText: new RegExp(term, 'i') }).first();
    await expect(suggestion).toBeVisible();
    const text = (await suggestion.innerText()).trim();
    await suggestion.click();
    await expect(search.input).toHaveValue(text);
  });

  test('Filters by division', async () => {
    let division = '';
    let divisionUrls: (string | null)[] = [];

    await test.step('Select a division', async () => {
      division = await search.selectOption('sector', 0);
      await search.submit();
      await search.expectParam('sector', division);
      await expect(search.selections).toHaveText([division]);

      const count = await search.getCount();
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThan(total);
      divisionUrls = await search.getResultUrls();

      await search.input.fill(KEYWORD);
      await search.submit();
      await search.expectParam('s', KEYWORD);
      const combinedCount = await search.getCount();
      expect(combinedCount).toBeGreaterThan(0);
      expect(combinedCount).toBeLessThan(count);
    });

    await test.step('Remove the selected division', async () => {
      await search.input.fill('');
      await search.submit();
      await search.selections.filter({ hasText: division }).click();
      await search.expectParam('sector', null);
      await expect.poll(() => search.getCount()).toBe(total);
    });

    await test.step('Select another division and clear all filters', async () => {
      const otherDivision = await search.selectOption('sector', 1);
      await search.submit();
      await expect(search.selections).toHaveText([otherDivision]);
      expect(await search.getResultUrls()).not.toEqual(divisionUrls);

      await search.clearAll();
      await search.expectParam('sector', null);
      await expect.poll(() => search.getCount()).toBe(total);
    });
  });

  test('Paging updates the results and the browser history', async ({ page }) => {
    const firstPage = await search.getResultUrls();

    await search.goToPage(2);
    await expect(search.activePage).toHaveText('2');
    const secondPage = await search.getResultUrls();
    expect(secondPage).not.toEqual(firstPage);

    await page.goBack();
    await search.expectFirstPage();
    expect(await search.getResultUrls()).toEqual(firstPage);

    await page.goForward();
    await search.expectParam('page', '2');
    await expect(search.activePage).toHaveText('2');
    expect(await search.getResultUrls()).toEqual(secondPage);

    await page.reload();
    await expect(search.activePage).toHaveText('2');
    expect(await search.getResultUrls()).toEqual(secondPage);
  });

  test('Result can be opened', async ({ page }) => {
    await search.cardLinks.first().click();

    await expect(page).not.toHaveURL(new RegExp(PATH));
    await expect(page).toHaveURL(/\/fi\/paattajat\/.+/);
    await expect(page.locator('.node--type-policymaker')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\S/);
  });
});
