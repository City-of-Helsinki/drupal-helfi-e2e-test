import { expect, type Page, test } from '@playwright/test';
import { firstHref } from '../../../utils/helpers';
import { DEFAULT_LANGUAGES, type Langcode } from '../../common/types/languagesType';
import { OFFICIAL_PATH, RECENT_DECISION_LINK } from './utils/constants';

// The switcher is also in the mobile menu, which is hidden on desktop.
const getLanguageLink = (page: Page, language: string) =>
  page.locator(`.language-link[lang="${language}"]`).filter({ visible: true });

const switchLanguage = async (page: Page, language: Langcode) => {
  await getLanguageLink(page, language).click();
  await expect(page.locator('html')).toHaveAttribute('lang', language);
};

const pages: { name: string; paths: Record<Langcode, string>; content: string }[] = [
  {
    name: 'Front page',
    paths: { fi: '/fi', sv: '/sv', en: '/en' },
    content: '.paatokset-decision-search-form',
  },
  {
    name: 'Decision search',
    paths: { fi: '/fi/asia', sv: '/sv/arende', en: '/en/case' },
    content: '#paatokset_search form',
  },
  {
    name: 'Policymakers',
    paths: { fi: '/fi/paattajat', sv: '/sv/beslutsfattare', en: '/en/decisionmakers' },
    content: '.node--type-landing-page',
  },
  {
    name: 'Meetings calendar',
    paths: { fi: '/fi/kokouskalenteri', sv: '/sv/moteskalender', en: '/en/meetings-calendar' },
    content: '.meetings-calendar__grid',
  },
];

test.describe('Language switcher', () => {
  for (const { name, paths, content } of pages) {
    test(name, async ({ page }) => {
      await page.goto(paths.fi);

      // Go through the other languages and return to Finnish.
      for (const language of [...DEFAULT_LANGUAGES.filter((langcode) => langcode !== 'fi'), 'fi'] as Langcode[]) {
        await test.step(`Switch to ${language}`, async () => {
          await switchLanguage(page, language);
          expect(new URL(page.url()).pathname).toBe(paths[language]);
          await expect(page.locator(content)).toBeVisible();
        });
      }
    });
  }

  test('Decision path is translated', async ({ page }) => {
    await page.goto(OFFICIAL_PATH, { waitUntil: 'domcontentloaded' });
    const path = await firstHref(page, RECENT_DECISION_LINK);
    await page.goto(path);
    const title = page.locator('h1.issue__title');

    await switchLanguage(page, 'sv');
    expect(new URL(page.url()).pathname).toBe(path.replace('/fi/asia/', '/sv/arende/'));
    await expect(title).toHaveText(/\S/);

    await switchLanguage(page, 'en');
    expect(new URL(page.url()).pathname).toBe(path.replace('/fi/asia/', '/en/case/'));
    await expect(title).toHaveText(/\S/);
  });
});
