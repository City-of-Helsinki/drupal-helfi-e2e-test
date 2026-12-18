import { expect, type Locator } from '@playwright/test';

/**
 * Parse the number from a result count text, e.g. "Yli 10 000 päätöstä".
 */
export const parseCount = (text: string): number => Number(text.replace(/\D/g, ''));

/**
 * Get the total number of items shown above a Views listing.
 */
export const getListingCount = async (view: Locator): Promise<number> => {
  const count = view.locator('.content-list-with-count__count');
  await expect(count).toHaveText(/\d/);

  return parseCount(await count.innerText());
};
