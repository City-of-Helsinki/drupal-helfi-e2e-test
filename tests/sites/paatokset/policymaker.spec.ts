import { expect, type Page, test } from '@playwright/test';
import { firstHref } from '../../../utils/helpers';
import { OFFICIAL_PATH, POLICYMAKER_PATH } from './utils/constants';
import { getListingCount } from './utils/listing';

type Member = {
  first_name: string;
  last_name: string;
  role: string;
  party: string | null;
};

const DEPUTY_ROLES = ['Varajäsen', 'Varavaltuutettu'];

const getFullName = (member: Member) => `${member.first_name} ${member.last_name}`;

test.describe('Policymaker pages', () => {
  test('Policymaker page shows its sections', async ({ page }) => {
    await page.goto(POLICYMAKER_PATH);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('kaupunginhallitus');
    await expect(page.locator('#recent-documents')).toBeVisible();
    await expect(page.locator('#meeting-calendar')).toBeVisible();
    await expect(page.locator('#members-list')).toBeVisible();
  });

  test('Documents can be opened from the listing', async ({ page }) => {
    await page.goto(`${POLICYMAKER_PATH}/asiakirjat`);
    expect(await getListingCount(page.locator('.views--policymaker-minutes'))).toBeGreaterThan(0);

    await page.goto(await firstHref(page, `.views--policymaker-minutes a[href*="${POLICYMAKER_PATH}/asiakirjat/"]`));
    await expect(page.locator('h1.minutes__header')).toHaveText(/\S/);
    await expect(page.locator('.agenda-item__subject').first()).toBeVisible();
  });

  test('Decisions are listed', async ({ page }) => {
    await page.goto(OFFICIAL_PATH, { waitUntil: 'domcontentloaded' });
    await page.goto(await firstHref(page, '#recent-decisions .view-all--decisions a'));

    const view = page.locator('.views--policymaker-documents');
    expect(await getListingCount(view)).toBeGreaterThan(0);
    await expect(view.locator('.card__link').first()).toHaveAttribute('href', /\/fi\/asia\//);
  });

  for (const { path, selector } of [
    { path: '/fi/paattajat', selector: 'main a[href*="/fi/paattajat/kaupungin"]' },
    { path: '/fi/paattajat/lautakunnat-ja-johtokunnat', selector: '.committees-and-boards-listing__item a' },
    { path: '/fi/paattajat/selaa-paattajia', selector: '.policymaker-browser__child-title-link' },
  ]) {
    test(`Policymaker can be opened from ${path}`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'domcontentloaded' });

      const response = await page.goto(await firstHref(page, selector));
      expect(response?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\S/);
      await expect(page.locator('.node--type-policymaker')).toBeVisible();
    });
  }
});

/**
 * The member search is a Vue app that replaces its mount element when rendered.
 */
test.describe('Policymaker member search', () => {
  const openMembers = async (page: Page) => {
    const responsePromise = page.waitForResponse((response) => response.url().includes('/ahjo_api/org_composition/'));
    await page.goto(POLICYMAKER_PATH, { waitUntil: 'domcontentloaded' });
    const response = await responsePromise;
    expect(response.status()).toBe(200);

    const members: Member[] = await response.json();
    const container = page.locator('#members-list .policymaker-members__container');
    const rows = container.locator('.member-row');
    await expect(rows.first()).toBeVisible();

    return {
      container,
      rows,
      names: rows.locator('.member-name'),
      parties: rows.locator('.member-party'),
      members: members.filter(({ role }) => !DEPUTY_ROLES.includes(role)),
      deputies: members.filter(({ role }) => DEPUTY_ROLES.includes(role)),
    };
  };

  test('Members are listed without deputies', async ({ page }) => {
    const { rows, names, members } = await openMembers(page);

    await expect(rows).toHaveCount(members.length);
    expect((await names.allInnerTexts()).sort()).toEqual(members.map(getFullName).sort());
    await expect(rows.locator('.member-role')).toHaveText(members.map(() => /\S/));
  });

  test('Members can be searched by name', async ({ page }) => {
    const { container, rows, names, members } = await openMembers(page);
    const input = container.getByLabel('Etsi jäsentä');

    const term = members[0].last_name.toLowerCase();
    const expected = members.filter(
      ({ first_name, last_name }) => first_name.toLowerCase().includes(term) || last_name.toLowerCase().includes(term),
    );
    await input.fill(term);
    await expect(rows).toHaveCount(expected.length);
    expect((await names.allInnerTexts()).sort()).toEqual(expected.map(getFullName).sort());

    await input.fill('xyzxyz');
    await expect(rows).toHaveCount(0);
    await expect(container.locator('.no-results')).toBeVisible();

    await input.fill('');
    await expect(rows).toHaveCount(members.length);
  });

  test('Members can be filtered by party', async ({ page }) => {
    const { container, rows, parties, members } = await openMembers(page);
    const select = container.locator('#filter-by-party');

    const party = members.find((member) => member.party)?.party as string;
    const expectedCount = members.filter((member) => member.party === party).length;
    await select.selectOption(party);
    await expect(rows).toHaveCount(expectedCount);
    await expect(parties).toHaveText(Array(expectedCount).fill(party));

    await select.selectOption({ index: 0 });
    await expect(rows).toHaveCount(members.length);
  });

  test('Members can be sorted by name and party', async ({ page }) => {
    const { container, names, parties, members } = await openMembers(page);
    const select = container.locator('#sorting');
    const lastNames = new Map(members.map((member) => [getFullName(member), member.last_name]));

    // Sort in the browser to use the same locale as the site.
    const sort = (values: string[]) =>
      page.evaluate((items) => items.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())), values);

    await select.selectOption('Valtuustoryhmän mukaan');
    await expect.poll(() => parties.allInnerTexts()).toEqual(await sort(await parties.allInnerTexts()));

    await select.selectOption('Nimen mukaan');
    const getLastNames = async () => (await names.allInnerTexts()).map((name) => lastNames.get(name));
    await expect.poll(getLastNames).toEqual(await sort([...lastNames.values()]));
  });

  test('Deputies can be shown', async ({ page }) => {
    const { container, rows, members, deputies } = await openMembers(page);
    test.skip(!deputies.length, 'The policymaker does not have deputies.');

    const checkbox = container.locator('#deputy_member');
    await checkbox.check();
    await expect(rows).toHaveCount(members.length + deputies.length);

    await checkbox.uncheck();
    await expect(rows).toHaveCount(members.length);
  });

  test('Member page can be opened', async ({ page }) => {
    const { rows, names } = await openMembers(page);

    const name = await names.first().innerText();
    await rows.first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
  });
});
