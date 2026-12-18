import { expect, type Page, test } from '@playwright/test';

const PATH = '/fi/paattajat/selaa-paattajia';

/** How many levels to move down the hierarchy. */
const DEPTH = 3;

type Level = { path: string; heading: string; items: string[] };

/**
 * The browser is an HTMX app: moving between levels replaces #policymaker-browser and pushes the new URL to
 * the browser history.
 */
const getBrowser = (page: Page) => page.locator('#policymaker-browser');
const getHeading = (page: Page) => getBrowser(page).locator('.policymaker-browser__current-level');
const getItems = (page: Page) => getBrowser(page).locator('.policymaker-browser__child-title');
const getBackLink = (page: Page) => getBrowser(page).locator('.policymaker-browser__breadcrumb__link');

const getLevel = async (page: Page): Promise<Level> => ({
  path: new URL(page.url()).pathname,
  heading: (await getHeading(page).innerText()).trim(),
  items: (await getItems(page).allInnerTexts()).map((item) => item.trim()),
});

const expectLevel = async (page: Page, level: Level) => {
  await expect.poll(() => new URL(page.url()).pathname).toBe(level.path);
  await expect(getHeading(page)).toHaveText(level.heading);
  await expect(getItems(page)).toHaveText(level.items);
};

/**
 * Moves down the hierarchy by expanding the first item that has a subtree, and returns the visited levels,
 * starting from the root.
 */
const browseDown = async (page: Page): Promise<Level[]> => {
  await page.goto(PATH);
  await expect(getItems(page).first()).toBeVisible();
  await expect(getBackLink(page)).toHaveCount(0);
  const levels = [await getLevel(page)];

  for (let depth = 1; depth <= DEPTH; depth++) {
    await test.step(`Move down to level ${depth}`, async () => {
      const parent = levels[levels.length - 1];
      const item = getBrowser(page)
        .locator('.policymaker-browser__child')
        .filter({ has: page.locator('.policymaker-browser__child__expand') })
        .first();
      const name = (await item.locator('.policymaker-browser__child-title').innerText()).trim();
      const path = (await item.locator('.policymaker-browser__child__expand').getAttribute('href')) as string;
      expect(path).toContain(`${PATH}/`);

      await item.locator('.policymaker-browser__child__expand').click();

      await expect.poll(() => new URL(page.url()).pathname).toBe(path);
      await expect(getHeading(page)).toHaveText(name);
      await expect(getItems(page).first()).toBeVisible();
      await expect(getBackLink(page)).toHaveAttribute('href', parent.path);
      if (parent.heading) {
        await expect(getBackLink(page)).toHaveText(parent.heading);
      }

      levels.push(await getLevel(page));
    });
  }

  return levels;
};

test.describe('Policymaker browser', () => {
  test('Hierarchy can be browsed down and back up', async ({ page }) => {
    const levels = await browseDown(page);

    for (let depth = levels.length - 2; depth >= 0; depth--) {
      await test.step(`Move back up to level ${depth}`, async () => {
        await getBackLink(page).click();
        await expectLevel(page, levels[depth]);
      });
    }

    await expect(getBackLink(page)).toHaveCount(0);
  });

  test('Browser history moves between levels', async ({ page }) => {
    const levels = await browseDown(page);
    const [parent, current] = levels.slice(-2);

    await page.goBack();
    await expectLevel(page, parent);

    await page.goForward();
    await expectLevel(page, current);
  });

  test('Level can be opened directly', async ({ page }) => {
    const current = (await browseDown(page)).at(-1) as Level;

    await page.goto(current.path);
    await expectLevel(page, current);
  });
});
