import { expect, type Locator, type Page, test } from '@playwright/test';

const PAGE_URL = '/fi/paatoksenteko-ja-hallinto/sisallonhallinta/sivujen-rakentaminen-drupalissa/komponentit/kuvat';
const GALLERY_PAGE_URL =
  '/fi/paatoksenteko-ja-hallinto/helfin-sisallontuottajan-opas/sivujen-rakentaminen-drupalissa/komponentit/kuvagalleria';

/**
 * Open the image viewer from an image link and wait for the image.
 */
const openViewer = async (page: Page, trigger?: Locator) => {
  trigger ??= page.getByRole('link', { name: 'Avaa kuva suurempana' }).first();
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Suurennettu kuva' });
  await expect(dialog, 'The image viewer opens').toBeVisible();

  const image = dialog.locator('.image-viewer__image');
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), {
      message: 'The image loads',
    })
    .toBe(true);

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

  test('Opens the image at 1× with the image focused', async ({ page }) => {
    const { dialog, image } = await openViewer(page);

    await expect(image, 'The image has focus').toBeFocused();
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

  test('Keeps focus inside the dialog when tabbing', async ({ page }) => {
    const { dialog } = await openViewer(page);
    const buttons = dialog.getByRole('button');
    const buttonCount = await buttons.count();

    for (let i = 0; i < buttonCount; i++) {
      await page.keyboard.press('Tab');
      await expect(buttons.nth(i), `Tab ${i + 1} focuses dialog button ${i + 1}`).toBeFocused();
    }

    await page.keyboard.press('Tab');
    await expect(buttons.first(), 'Tab on the last button focuses the first button').toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await expect(buttons.last(), 'Shift+Tab on the first button focuses the last button').toBeFocused();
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

  test('Hides the gallery navigation for a single image', async ({ page }) => {
    const { dialog } = await openViewer(page);

    await expect(dialog.getByRole('button', { name: 'Seuraava kuva' }), 'The next button is hidden').toBeHidden();
    await expect(dialog.locator('.image-viewer__counter'), 'The image counter is hidden').toBeHidden();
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

test.describe('Image viewer in an image gallery', () => {
  let triggers: Locator;
  let total: number;

  test.beforeEach(async ({ page }) => {
    // Skip the slide animation between images.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(GALLERY_PAGE_URL, { waitUntil: 'domcontentloaded' });
    triggers = page.locator('.image-gallery').first().getByRole('link', { name: 'Avaa kuva suurempana' });
    total = await triggers.count();
    expect(total, 'The gallery has at least three images').toBeGreaterThanOrEqual(3);
  });

  test('Opens the first image with the position shown and previous disabled', async ({ page }) => {
    const { dialog } = await openViewer(page, triggers.first());

    await expect(dialog.locator('.image-viewer__counter'), 'The counter shows the first image').toHaveText(
      `1 / ${total}`,
    );
    await expect(dialog.getByRole('button', { name: 'Edellinen kuva' }), 'Previous is disabled').toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(dialog.getByRole('button', { name: 'Seuraava kuva' }), 'Next is enabled').toHaveAttribute(
      'aria-disabled',
      'false',
    );
  });

  test('Opens the clicked image', async ({ page }) => {
    const { dialog, image } = await openViewer(page, triggers.nth(1));

    await expect(dialog.locator('.image-viewer__counter'), 'The counter shows the second image').toHaveText(
      `2 / ${total}`,
    );
    await expect(image, 'The second image is shown').toHaveAttribute(
      'src',
      await triggers.nth(1).evaluate((link: HTMLAnchorElement) => link.href),
    );
  });

  test('Browses the images with the previous/next buttons and announces the position', async ({ page }) => {
    const { dialog, image } = await openViewer(page, triggers.first());
    const counter = dialog.locator('.image-viewer__counter');
    const previous = dialog.getByRole('button', { name: 'Edellinen kuva' });
    const announcer = dialog.locator('.visually-hidden[role="status"]');

    await dialog.getByRole('button', { name: 'Seuraava kuva' }).click();
    await expect(counter, 'The counter shows the second image').toHaveText(`2 / ${total}`);
    await expect(image, 'The second image is shown').toHaveAttribute(
      'src',
      await triggers.nth(1).evaluate((link: HTMLAnchorElement) => link.href),
    );
    await expect(announcer, 'The image position is announced').toHaveText(`Kuva 2, kuvia yhteensä ${total}`);
    await expect(previous, 'Previous is enabled').toHaveAttribute('aria-disabled', 'false');

    await previous.click();
    await expect(counter, 'The counter shows the first image again').toHaveText(`1 / ${total}`);
    await expect(image, 'The first image is shown again').toHaveAttribute(
      'src',
      await triggers.first().evaluate((link: HTMLAnchorElement) => link.href),
    );
  });

  test('Stays on the last image when next is pressed', async ({ page }) => {
    const { dialog } = await openViewer(page, triggers.last());
    const counter = dialog.locator('.image-viewer__counter');
    const next = dialog.getByRole('button', { name: 'Seuraava kuva' });

    await expect(counter, 'The counter shows the last image').toHaveText(`${total} / ${total}`);
    await expect(next, 'Next is disabled').toHaveAttribute('aria-disabled', 'true');

    // Click the disabled button.
    await next.click({ force: true });
    await expect(counter, 'The counter still shows the last image').toHaveText(`${total} / ${total}`);
  });

  test('Changes the image with the left and right arrow keys at 1×', async ({ page }) => {
    const { dialog } = await openViewer(page);
    const counter = dialog.locator('.image-viewer__counter');

    await page.keyboard.press('ArrowRight');
    await expect(counter, 'Right arrow shows the next image').toHaveText(`2 / ${total}`);

    await page.keyboard.press('ArrowLeft');
    await expect(counter, 'Left arrow shows the previous image').toHaveText(`1 / ${total}`);

    await page.keyboard.press('ArrowLeft');
    await expect(counter, 'Left arrow stays on the first image').toHaveText(`1 / ${total}`);
  });

  test('Resets the zoom when the image changes', async ({ page }) => {
    const { dialog } = await openViewer(page, triggers.first());
    const level = dialog.locator('.image-viewer__level');

    await dialog.getByRole('button', { name: 'Lähennä' }).click();
    await expect(level, 'The zoom level is 2×').toHaveText('2×');

    await dialog.getByRole('button', { name: 'Seuraava kuva' }).click();
    await expect(level, 'The zoom level is back at 1×').toHaveText('1×');
    expect(await getPan(page), 'The image is centred').toEqual({ x: 0, y: 0 });
  });

  test('Updates the caption when the image changes', async ({ page }) => {
    const first =
      (await triggers.first().getAttribute('data-caption')) || (await triggers.first().getAttribute('data-credit'));
    const second =
      (await triggers.nth(1).getAttribute('data-caption')) || (await triggers.nth(1).getAttribute('data-credit'));
    test.skip(!first || !second, 'The first two gallery images need a caption or a photographer.');

    const { dialog } = await openViewer(page, triggers.first());
    const caption = dialog.locator('.image-viewer__caption');

    await dialog.getByRole('button', { name: 'Kuvan tiedot' }).click();
    await expect(caption, 'The caption of the first image is shown').toContainText(first ?? '');

    await dialog.getByRole('button', { name: 'Seuraava kuva' }).click();
    await expect(caption, 'The caption of the second image is shown').toContainText(second ?? '');
  });
});
