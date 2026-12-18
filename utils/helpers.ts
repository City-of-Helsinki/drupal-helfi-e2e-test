import { expect, type Page } from '@playwright/test';

/**
 * Verify that a React search has fully loaded.
 *
 * @param page - Playwright Page object representing the browser page.
 * @param root - Selector of the element wrapping the search.
 * @param results - Selector of the results container.
 */
const verifyReact = async (page: Page, root: string, results: string = '.react-search__results') => {
  // Expect the form and results container to be visible.
  await expect(page.locator(`${root} .hdbt-search--react__form-container`)).toBeVisible();
  await expect(page.locator(`${root} ${results}`)).toBeVisible();

  // Wait for the loading skeleton to be replaced with the results.
  await expect(page.locator(`${root} .card--ghost`)).toHaveCount(0);
};

/**
 * Get the href of the first link matching the selector.
 *
 * Useful for opening content found from a listing instead of relying on
 * hard-coded URLs, which might not exist in every environment.
 *
 * @param page - Playwright Page object representing the browser page.
 * @param selector - Selector matching the link elements.
 * @returns The href attribute of the first matching link.
 */
const firstHref = async (page: Page, selector: string): Promise<string> => {
  const link = page.locator(selector).first();
  await expect(link, `Expected at least one link matching "${selector}"`).toHaveAttribute('href', /.+/);

  return (await link.getAttribute('href')) as string;
};

export { firstHref, verifyReact };
