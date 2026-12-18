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
    content: 'main h1',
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

  test('Decision stays the same', async ({ page }) => {
    await page.goto(OFFICIAL_PATH, { waitUntil: 'domcontentloaded' });
    const path = await firstHref(page, RECENT_DECISION_LINK);
    await page.goto(path);
    const title = page.locator('h1.issue__title');
    const initialTitle = (await title.innerText()).trim();

    // Decisions are in Finnish regardless of the language of the page.
    await switchLanguage(page, 'sv');
    expect(new URL(page.url()).pathname).toBe(path.replace('/fi/asia/', '/sv/arende/'));
    await expect(title).toHaveText(initialTitle);

    await switchLanguage(page, 'en');
    expect(new URL(page.url()).pathname).toBe(path.replace('/fi/asia/', '/en/case/'));
    await expect(title).toHaveText(initialTitle);
  });

  test('Missing translation is informed', async ({ page }) => {
    await page.goto('/fi/kuulutukset-ja-ilmoitukset');

    await expect(getLanguageLink(page, 'en')).toHaveCount(0);
    await page.locator('.js-language-toast--en-button').filter({ visible: true }).click();
    await expect(page.locator('#language-toast--en-dropdown').filter({ visible: true })).toHaveCount(1);

    await switchLanguage(page, 'sv');
    await expect(page).toHaveURL(/\/sv\/kungorelser-och-annonser$/);
  });
});
