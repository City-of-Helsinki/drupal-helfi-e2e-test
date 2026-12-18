import { test as setup } from '@playwright/test';
import { cookieHandler, dialogHandler } from './handlers';
import { getStorageStatePath } from './storagePath';

/**
 * Gives cookie consent and disables the survey dialog on the site's own
 * domain, and saves the state for the site's tests.
 *
 * Runs once per site as the `<site>-setup` project (see playwright.config.ts).
 */
setup('Give cookie consent', async ({ page }, testInfo) => {
  const site = testInfo.project.name.replace(/-setup$/, '');

  await page.goto('/');
  await cookieHandler(page);
  await dialogHandler(page);

  await page.context().storageState({ path: getStorageStatePath(site) });
});
