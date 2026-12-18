import { expect, test } from '@playwright/test';
import { ReactSearch } from './utils/reactSearch';

const PATH = '/fi/asia';

// A keyword with fewer results than the maximum number shown by the search (10 000).
// Otherwise narrowing down the results would not be visible in the result count.
const KEYWORD = 'puisto';
const TOPIC = 'Maankäyttö, rakentaminen ja asuminen';

/** Parse a date in D.M.YYYY format to a comparable number. */
const parseDate = (date: string): number => {
  const [day, month, year] = date.split('.').map(Number);
  return year * 10_000 + month * 100 + day;
};

const getDates = async (search: ReactSearch): Promise<number[]> => {
  await search.waitForResults();
  const dates = await search.cards.locator('.card__meta', { hasText: 'Ajankohta' }).allInnerTexts();
  return dates.map((date) => parseDate(date.replace(/[^\d.]/g, '')));
};

test.describe('Decision search', () => {
  let search: ReactSearch;

  test.beforeEach(({ page }) => {
    search = new ReactSearch(page, PATH);
  });

  test('Shows results by default', async () => {
    await search.open();
    expect(await search.getCount()).toBeGreaterThan(0);
    await expect(search.cardLinks.first()).toBeVisible();
  });

  test('Searches with a keyword', async () => {
    await search.open();
    const total = await search.getCount();

    await search.input.fill(KEYWORD);
    await search.submit();
    await search.expectParam('s', KEYWORD);

    const count = await search.getCount();
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(total);
  });

  test('Shows suggestions while typing', async () => {
    const term = 'asemakaav';
    await search.open();
    await search.input.pressSequentially(term, { delay: 50 });

    const suggestion = search.suggestions.filter({ hasText: new RegExp(term, 'i') }).first();
    await expect(suggestion).toBeVisible();
    const text = (await suggestion.innerText()).trim();
    await suggestion.click();
    await expect(search.input).toHaveValue(text);

    await search.submit();
    await search.expectParam('s', text);
    expect(await search.getCount()).toBeGreaterThan(0);
  });

  test('Result can be opened', async ({ page }) => {
    await search.open();
    await search.cardLinks.first().click();

    await expect(page).toHaveURL(/\/fi\/asia\/.+/);
    await expect(page.locator('h1.issue__title')).toHaveText(/\S/);
  });

  test.describe('Filters', () => {
    let total: number;

    test.beforeEach(async () => {
      await search.open({ s: KEYWORD });
      total = await search.getCount();
    });

    const expectFiltered = async () => {
      const count = await search.getCount();
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThan(total);
      return count;
    };

    test('Topic', async () => {
      await search.selectOption('category', TOPIC);
      await search.submit();

      await expect.poll(() => search.getParam('category')).toBeTruthy();
      await expect(search.selections).toHaveText([TOPIC]);
      await expectFiltered();
    });

    test('Decision-maker', async ({ page }) => {
      const name = 'Kaupunkiympäristölautakunta';
      const options = await search.openSelect('dm');
      await page.locator('#dm-input-element').fill(name);
      const option = options.filter({ hasText: new RegExp(`^\\s*${name}( -|\\s*$)`) }).first();
      await option.click();
      await page.keyboard.press('Escape');
      await search.submit();

      await expect.poll(() => search.getParam('dm')).toBeTruthy();
      await expect(search.selections).toHaveCount(1);
      await expect(search.selections).toContainText(name);
      await expectFiltered();

      for (const card of await search.cards.all()) {
        await expect(card.locator('.card__meta', { hasText: 'Päättäjä' })).toContainText(name);
      }
    });

    test('Date presets', async ({ page }) => {
      const counts: number[] = [];

      for (const preset of ['PAST_WEEK', 'PAST_MONTH', 'PAST_YEAR']) {
        await test.step(preset, async () => {
          // Reset the search, as the panel closes when clicking outside of it.
          await search.open({ s: KEYWORD });
          await page.locator('#date-filter').click();
          await page.locator(`#${preset}`).click();
          await search.submit();

          await expect.poll(() => search.getParam('from')).toBeTruthy();
          await expect(search.selections).toHaveText([`${search.getParam('from')} - ${search.getParam('to')}`]);
          counts.push(await search.getCount());
        });
      }

      const [week, month, year] = counts;
      expect(year).toBeGreaterThan(0);
      expect(week).toBeLessThanOrEqual(month);
      expect(month).toBeLessThanOrEqual(year);
      expect(year).toBeLessThan(total);
    });

    test('Custom date range', async ({ page }) => {
      const lastYear = new Date().getFullYear() - 1;
      const from = `1.2.${lastYear}`;
      const to = `30.11.${lastYear}`;

      await page.locator('#date-filter').click();
      await page.locator('#date-filter-panel .date-filter__inner-control').click();
      await page.locator('#from').fill(from);
      await page.locator('#to').fill(to);
      // Close the panel, as it covers the submit button.
      await page.locator('#date-filter').click();
      await search.submit();

      await search.expectParam('from', from);
      await search.expectParam('to', to);
      await expect(search.selections).toHaveText([`${from} - ${to}`]);
      await expectFiltered();

      for (const date of await getDates(search)) {
        expect(date).toBeGreaterThanOrEqual(parseDate(from));
        expect(date).toBeLessThanOrEqual(parseDate(to));
      }
    });

    for (const { id, label } of [
      { id: 'bodies', label: 'Toimielinten päätökset' },
      { id: 'trustees', label: 'Viranhaltijoiden päätökset' },
    ]) {
      test(label, async () => {
        await search.form.getByRole('checkbox', { name: label }).check();
        await search.submit();

        await search.expectParam(id, 'true');
        await expect(search.selections).toHaveText([label]);
        await expectFiltered();
      });
    }

    test('Combined filters can be removed', async () => {
      const bodies = 'Toimielinten päätökset';

      await search.selectOption('category', TOPIC);
      await search.submit();
      await expect(search.selections).toHaveText([TOPIC]);
      const topicCount = await expectFiltered();

      await search.form.getByRole('checkbox', { name: bodies }).check();
      await search.submit();
      await expect(search.selections).toHaveText([TOPIC, bodies]);
      const combinedCount = await search.getCount();
      expect(combinedCount).toBeGreaterThan(0);
      expect(combinedCount).toBeLessThan(topicCount);

      await test.step('Remove a single filter', async () => {
        await search.selections.filter({ hasText: TOPIC }).click();
        await search.expectParam('category', null);
        await expect(search.selections).toHaveCount(1);
        await expectFiltered();
      });

      await test.step('Clear all filters', async () => {
        await search.clearAll();
        await search.expectParam('bodies', null);
        await search.expectParam('s', null);
        await expect(search.selections).toHaveCount(0);
        expect(await search.getCount()).toBeGreaterThanOrEqual(total);
      });
    });
  });

  test('Results can be sorted', async ({ page }) => {
    await search.open({ s: KEYWORD });

    const sortBy = async (name: string, value: string) => {
      await search.results.locator('.hdbt-search--react__results--sort').getByRole('combobox').click();
      await page.getByRole('option', { name }).click();
      await search.expectParam('sort', value);
      return getDates(search);
    };

    const oldest = await sortBy('Vanhimmat ensin', 'oldest');
    expect(oldest.length).toBeGreaterThan(1);
    expect(oldest).toEqual([...oldest].sort((a, b) => a - b));

    const newest = await sortBy('Uusimmat ensin', 'newest');
    expect(newest).toEqual([...newest].sort((a, b) => b - a));
    expect(newest[0]).toBeGreaterThan(oldest[0]);

    await sortBy('Osuvimmat ensin', 'relevance');
  });

  test('Paging updates the results and the browser history', async ({ page }) => {
    await search.open({ s: KEYWORD });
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
  });

  test('Search is restored from the URL', async ({ page }) => {
    await search.open({ s: KEYWORD });
    await search.form.getByRole('checkbox', { name: 'Toimielinten päätökset' }).check();
    await search.submit();
    await search.goToPage(2);
    const urls = await search.getResultUrls();

    await page.reload();
    await search.waitForResults();

    await expect(search.input).toHaveValue(KEYWORD);
    await expect(search.form.getByRole('checkbox', { name: 'Toimielinten päätökset' })).toBeChecked();
    await expect(search.activePage).toHaveText('2');
    expect(await search.getResultUrls()).toEqual(urls);
  });
});
