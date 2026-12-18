import { expect, type Page, test } from '@playwright/test';
import { firstHref } from '../../../utils/helpers';
import { getListingCount } from './utils/listing';

const PATH = '/fi/kuulutukset-ja-ilmoitukset';

const getView = (page: Page) => page.locator('.views--all-articles');

const filterByYear = async (page: Page, year: string) => {
  const view = getView(page);
  await view.locator('select[name="year"]').selectOption(year);
  await view.getByRole('button', { name: 'Etsi' }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get('year')).toBe(year);
};

const getVisibleYears = async (page: Page): Promise<string[]> => {
  const dates = await getView(page)
    .locator('.card time')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('datetime') ?? ''));

  return [...new Set(dates.map((date) => date.slice(0, 4)))];
};

test.describe('Notices', () => {
  test('Notice can be opened from the listing', async ({ page }) => {
    await page.goto(PATH);
    expect(await getListingCount(getView(page))).toBeGreaterThan(0);

    const response = await page.goto(await firstHref(page, '.views--all-articles .card__link'));
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\S/);
    await expect(page.getByRole('article').first()).toContainText(/\S/);
  });

  test('Notices can be filtered by year', async ({ page }) => {
    await page.goto(PATH);

    const select = getView(page).locator('select[name="year"]');
    await expect(select).toHaveValue('');

    const total = await getListingCount(getView(page));
    const years = await select
      .locator('option')
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value).filter(Boolean));
    expect(years.length).toBeGreaterThan(1);

    for (const year of years.slice(0, 2)) {
      await test.step(`Filter by year ${year}`, async () => {
        await filterByYear(page, year);
        await expect.poll(() => getVisibleYears(page)).toEqual([year]);
        await expect(select).toHaveValue(year);

        const count = await getListingCount(getView(page));
        expect(count).toBeGreaterThan(0);
        expect(count).toBeLessThan(total);
      });
    }

    await test.step('Show all years', async () => {
      await filterByYear(page, '');
      await expect.poll(() => getListingCount(getView(page))).toBe(total);
    });
  });

  test('Paging keeps the selected year', async ({ page }) => {
    await page.goto(PATH);

    // Use the previous year, as the current year may not have enough notices for paging yet (e.g. in January).
    // The first option is "Kaikki vuodet" and the second one is the current year.
    const year = await getView(page).locator('select[name="year"] option').nth(2).getAttribute('value');
    await filterByYear(page, year as string);
    await expect.poll(() => getVisibleYears(page)).toEqual([year]);

    const firstNotice = await firstHref(page, '.views--all-articles .card__link');
    await getView(page).locator('.hds-pagination').getByRole('link', { name: 'Sivu 2', exact: true }).click();

    // Drupal's page numbers start from zero.
    await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('1');
    expect(new URL(page.url()).searchParams.get('year')).toBe(year);
    await expect(getView(page).locator('.card__link').first()).not.toHaveAttribute('href', firstNotice);
    expect(await getVisibleYears(page)).toEqual([year]);
  });
});
