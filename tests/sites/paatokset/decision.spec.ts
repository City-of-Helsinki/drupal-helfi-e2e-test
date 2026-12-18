import { expect, type Page, test } from '@playwright/test';
import { firstHref } from '../../../utils/helpers';
import { CASE_WITH_HISTORY, OFFICIAL_PATH, RECENT_DECISION_LINK } from './utils/constants';

const getDiaryNumber = (page: Page) => page.locator('.issue__diarynumber');

test.describe('Decision and case pages', () => {
  test('Decision page shows the decision', async ({ page }) => {
    await page.goto(OFFICIAL_PATH, { waitUntil: 'domcontentloaded' });
    await page.goto(await firstHref(page, RECENT_DECISION_LINK));

    await expect(page.locator('#case-header')).toBeVisible();
    await expect(page.locator('h1.issue__title')).toHaveText(/\S/);
    await expect(page.locator('.issue-content__container')).toBeVisible();

    // A decision that belongs to a case has the case id in its URL, e.g. /fi/asia/hel-2026-017632/<id>,
    // and shows it as the diary number, e.g. HEL 2026-017632.
    const caseId = new URL(page.url()).pathname.match(/\/asia\/([a-z]+-\d{4}-\d+)\//)?.[1];
    if (caseId) {
      await expect(getDiaryNumber(page).locator('span')).toHaveText(caseId.toUpperCase().replace('-', ' '));
    } else {
      await expect(getDiaryNumber(page)).toHaveCount(0);
    }
  });

  test('Attachment can be opened', async ({ page }) => {
    await page.goto(CASE_WITH_HISTORY.path);

    // Attachments are PDF files on the Ahjo publication server. Confidential attachments have no link.
    const response = await page.request.head(await firstHref(page, '.issue__attachment a'));
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
  });

  test('Process history dropdown changes the decision', async ({ page }) => {
    await page.goto(CASE_WITH_HISTORY.path);
    await expect(getDiaryNumber(page).locator('label')).toHaveText('Diaarinumero');
    await expect(getDiaryNumber(page).locator('span')).toHaveText(CASE_WITH_HISTORY.diaryNumber);

    const button = page.locator('.issue__meetings-dropdown button');
    const content = page.locator('.issue-content__container');
    const initialContent = await content.innerText();

    const option = page.locator('#issue__meetings-select li[aria-selected="false"]').first();
    const url = await option.getAttribute('data-url');
    const title = await option.getAttribute('title');
    expect(url).toBeTruthy();
    expect(title).toBeTruthy();

    await button.click();
    await option.click();

    await expect(page).toHaveURL(url as string);
    await expect(button).toContainText(title as string);
    await expect.poll(() => content.innerText()).not.toBe(initialContent);
  });

  test('Previous and next links move between decisions', async ({ page }) => {
    await page.goto(CASE_WITH_HISTORY.path);

    // The newest decision is shown first.
    const newestUrl = await page.locator('#issue__meetings-select li[aria-selected="true"]').getAttribute('data-url');

    const previous = page.locator('.decision-navigation-button--previous');
    const previousUrl = (await previous.getAttribute('href')) as string;
    expect(previousUrl).toContain(`${CASE_WITH_HISTORY.path}/`);
    await previous.click();
    await expect(page).toHaveURL(previousUrl);

    await page.locator('.decision-navigation-button--next').click();
    await expect(page).toHaveURL(newestUrl as string);
  });
});
