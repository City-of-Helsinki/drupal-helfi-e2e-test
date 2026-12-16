import { expect, type Page, test } from '@playwright/test';

const PAGE_URL = '/fi/paatoksenteko-ja-hallinto/sisallonhallinta/sivujen-rakentaminen-drupalissa/komponentit/kuvat';

/**
 * Open the image viewer from the first image link and wait for the image.
 */
const openViewer = async (page: Page) => {
  const trigger = page.getByRole('link', { name: 'Avaa kuva suurempana' }).first();
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Suurennettu kuva' });
  await expect(dialog, 'The image viewer opens').toBeVisible();

  const image = dialog.locator('.image-viewer__image');
  await expect(image, 'The image loads').toBeVisible();

  return { trigger, dialog, image };
};

/**
 * Read the image pan offset from its transform.
 */
const getPan = (page: Page) =>
  page.locator('.image-viewer__image').evaluate((img: HTMLElement) => {
    const match = img.style.transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
    return match ? { x: Number(match[1]), y: Number(match[2]) } : { x: 0, y: 0 };
  });

test.describe('Image viewer', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded' });
  });

  test('Opens the image at 1× with the dialog focused', async ({ page }) => {
    const { dialog } = await openViewer(page);

    await expect(dialog, 'The dialog has focus').toBeFocused();
    await expect(dialog.locator('.image-viewer__level'), 'The zoom level is 1×').toHaveText('1×');
    await expect(dialog.getByRole('button', { name: 'Loitonna' }), 'Zoom out is disabled').toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(dialog.getByRole('button', { name: 'Lähennä' }), 'Zoom in is enabled').toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  test('Closes with the close button and returns focus to the image link', async ({ page }) => {
    const { trigger, dialog } = await openViewer(page);

    await dialog.getByRole('button', { name: 'Sulje' }).click();

    await expect(dialog, 'The image viewer closes').toBeHidden();
    await expect(trigger, 'The image link has focus').toBeFocused();
  });

  test('Closes with Escape and returns focus to the image link', async ({ page }) => {
    const { trigger, dialog } = await openViewer(page);

    await page.keyboard.press('Escape');

    await expect(dialog, 'The image viewer closes').toBeHidden();
    await expect(trigger, 'The image link has focus').toBeFocused();
  });

  test('Keeps focus off the page behind the dialog when tabbing', async ({ page }) => {
    const { dialog } = await openViewer(page);
    const buttons = dialog.getByRole('button');
    const buttonCount = await buttons.count();

    for (let i = 0; i < buttonCount; i++) {
      await page.keyboard.press('Tab');
      await expect(buttons.nth(i), `Tab ${i + 1} focuses dialog button ${i + 1}`).toBeFocused();
    }

    // Tab past the last button to leave the page.
    await page.keyboard.press('Tab');
    const focusOnPage = await dialog.evaluate(
      (element) => document.activeElement !== document.body && !element.contains(document.activeElement),
    );
    expect(focusOnPage, 'Focus does not move to the page behind the dialog').toBe(false);

    await page.keyboard.press('Tab');
    await expect(buttons.first(), 'Focus returns to the first dialog button').toBeFocused();
  });

  test('Steps the zoom level with the zoom buttons and announces it', async ({ page }) => {
    const { dialog } = await openViewer(page);
    const level = dialog.locator('.image-viewer__level');
    const zoomIn = dialog.getByRole('button', { name: 'Lähennä' });
    const zoomOut = dialog.getByRole('button', { name: 'Loitonna' });
    const announcer = dialog.locator('.visually-hidden[role="status"]');

    for (const step of [2, 3, 4]) {
      await zoomIn.click();
      await expect(level, `The zoom level is ${step}×`).toHaveText(`${step}×`);
      await expect(announcer, `The zoom level ${step} is announced`).toHaveText(`Suurennustaso ${step}`);
    }

    await expect(zoomIn, 'Zoom in is disabled at 4×').toHaveAttribute('aria-disabled', 'true');
    await expect(dialog.locator('.image-viewer__stage'), 'The stage is marked as zoomed').toHaveClass(
      /image-viewer__stage--zoomed/,
    );

    await zoomOut.click();
    await expect(level, 'The zoom level is 3×').toHaveText('3×');
    await expect(zoomIn, 'Zoom in is enabled below 4×').toHaveAttribute('aria-disabled', 'false');
  });

  test('Pans the image with the arrow keys only when zoomed', async ({ page }) => {
    const { dialog } = await openViewer(page);

    await page.keyboard.press('ArrowLeft');
    expect(await getPan(page), 'The image stays centred at 1×').toEqual({ x: 0, y: 0 });

    await dialog.getByRole('button', { name: 'Lähennä' }).click();
    await expect(dialog.locator('.image-viewer__level'), 'The zoom level is 2×').toHaveText('2×');

    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowUp');
    await expect.poll(() => getPan(page), { message: 'The image pans when zoomed' }).not.toEqual({ x: 0, y: 0 });
  });

  test('Pans the clicked point of a zoomed image towards the centre', async ({ page }) => {
    const { dialog } = await openViewer(page);

    await dialog.getByRole('button', { name: 'Lähennä' }).click();
    await expect(dialog.locator('.image-viewer__level'), 'The zoom level is 2×').toHaveText('2×');

    // Click left of the stage centre.
    const box = await dialog.locator('.image-viewer__stage').boundingBox();
    if (!box) throw new Error('The stage has no bounding box.');
    await page.mouse.click(box.x + box.width / 2 - 100, box.y + box.height / 2);

    await expect
      .poll(async () => (await getPan(page)).x, { message: 'The image pans right towards the clicked point' })
      .toBeGreaterThan(0);
  });

  test('Springs a dragged image back inside the edge on release', async ({ page }) => {
    const { dialog } = await openViewer(page);

    await dialog.getByRole('button', { name: 'Lähennä' }).click();
    await expect(dialog.locator('.image-viewer__level'), 'The zoom level is 2×').toHaveText('2×');

    const box = await dialog.locator('.image-viewer__stage').boundingBox();
    if (!box) throw new Error('The stage has no bounding box.');
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    // Drag far past the left edge.
    await page.mouse.move(centerX, centerY);
    await page.mouse.down();
    await page.mouse.move(centerX + box.width, centerY, { steps: 10 });
    const draggedX = (await getPan(page)).x;
    expect(draggedX, 'The image follows the drag').toBeGreaterThan(0);

    await page.mouse.up();
    await expect
      .poll(async () => (await getPan(page)).x, { message: 'The image springs back inside the edge' })
      .toBeLessThan(draggedX);
  });

  test('Toggles the caption with the info button', async ({ page }) => {
    const { dialog } = await openViewer(page);
    const infoButton = dialog.getByRole('button', { name: 'Kuvan tiedot' });
    const caption = dialog.locator('.image-viewer__caption');

    await expect(infoButton, 'The caption starts closed').toHaveAttribute('aria-expanded', 'false');
    await expect(caption, 'The caption is hidden').toBeHidden();

    await infoButton.click();
    await expect(infoButton, 'The caption is open').toHaveAttribute('aria-expanded', 'true');
    await expect(caption, 'The caption is visible').toBeVisible();
    await expect(caption, 'The caption has text').not.toBeEmpty();

    await infoButton.click();
    await expect(infoButton, 'The caption is closed again').toHaveAttribute('aria-expanded', 'false');
    await expect(caption, 'The caption is hidden again').toBeHidden();
  });

  test('Hides and shows the controls and moves focus between the toggle buttons', async ({ page }) => {
    const { dialog } = await openViewer(page);
    const hideControls = dialog.getByRole('button', { name: 'Piilota ohjaimet' });
    const showControls = dialog.getByRole('button', { name: 'Näytä ohjaimet' });
    const zoomIn = dialog.getByRole('button', { name: 'Lähennä' });

    await expect(showControls, 'The show controls button is hidden').toBeHidden();

    await hideControls.click();
    await expect(zoomIn, 'The zoom buttons are hidden').toBeHidden();
    await expect(hideControls, 'The hide controls button is hidden').toBeHidden();
    await expect(showControls, 'The show controls button has focus').toBeFocused();

    await page.keyboard.press('Enter');
    await expect(zoomIn, 'The zoom buttons are visible again').toBeVisible();
    await expect(showControls, 'The show controls button is hidden again').toBeHidden();
    await expect(hideControls, 'The hide controls button has focus').toBeFocused();
  });
});
