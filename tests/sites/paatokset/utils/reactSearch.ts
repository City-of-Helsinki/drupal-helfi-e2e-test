import { expect, type Locator, type Page } from '@playwright/test';
import { verifyReact } from '../../../../utils/helpers';
import { parseCount } from './listing';

const ROOT = '#paatokset_search';

/**
 * Locators and actions shared by the decision and policymaker searches.
 */
export class ReactSearch {
  readonly form: Locator;
  readonly input: Locator;
  readonly suggestions: Locator;
  readonly selections: Locator;
  readonly results: Locator;
  readonly cards: Locator;
  readonly cardLinks: Locator;
  readonly activePage: Locator;

  constructor(
    readonly page: Page,
    readonly path: string,
  ) {
    const root = page.locator(ROOT);
    this.form = root.getByRole('search');
    this.input = this.form.locator('.hdbt-search__search-input input');
    this.suggestions = this.form.locator('.hdbt-search__search-input').getByRole('option');
    this.selections = this.form.locator('.hdbt-search__remove-selection-button');
    this.results = root.locator('.react-search__results');
    this.cards = this.results.locator('.card');
    this.cardLinks = this.results.locator('.card__link');
    this.activePage = this.results.locator('.hds-pagination__item-link--active');
  }

  /** Open the search, optionally with search parameters. */
  async open(params: Record<string, string> = {}) {
    const query = new URLSearchParams(params).toString();
    await this.page.goto(query ? `${this.path}?${query}` : this.path, { waitUntil: 'domcontentloaded' });
    await this.waitForResults();
  }

  async waitForResults() {
    await expect(this.results).toBeVisible({ timeout: 15_000 });
    await expect(this.results.locator('.card--ghost')).toHaveCount(0, { timeout: 15_000 });
    await verifyReact(this.page, ROOT);
  }

  async submit() {
    await this.form.locator('.hdbt-search--react__submit-button').click();
    await this.waitForResults();
  }

  /** Get the total number of results. The decision search caps this to 10 000. */
  async getCount(): Promise<number> {
    await this.waitForResults();
    return parseCount(await this.results.locator('.hdbt-search--react__results--title').innerText());
  }

  async getResultUrls(): Promise<(string | null)[]> {
    await this.waitForResults();
    return this.cardLinks.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  }

  getParam(name: string): string | null {
    return new URL(this.page.url()).searchParams.get(name);
  }

  async expectParam(name: string, value: string | null) {
    await expect.poll(() => this.getParam(name), `URL parameter "${name}"`).toBe(value);
  }

  /** Open a HDS select. */
  async openSelect(id: string): Promise<Locator> {
    await this.form.locator(`#${id}-main-button`).click();
    return this.form.locator(`#${id}`).getByRole('option');
  }

  /** Select an option by its label or index from a HDS select and return its label. */
  async selectOption(id: string, value: string | number): Promise<string> {
    const options = await this.openSelect(id);
    const option = typeof value === 'number' ? options.nth(value) : options.filter({ hasText: value });
    await expect(option).toBeVisible();
    const label = (await option.innerText()).trim();
    await option.click();
    await this.page.keyboard.press('Escape');
    return label;
  }

  async clearAll() {
    await this.form.locator('.hdbt-search__clear-all-button').click();
    await this.waitForResults();
  }

  async goToPage(number: number) {
    await this.results.locator('.hds-pagination__item-link', { hasText: new RegExp(`^${number}$`) }).click();
    await this.expectParam('page', String(number));
    await this.waitForResults();
  }

  async expectFirstPage() {
    // The page parameter can be left out from the URL of the first page.
    await expect.poll(() => this.getParam('page') ?? '1', 'URL parameter "page"').toBe('1');
    await expect(this.activePage).toHaveText('1');
  }
}
