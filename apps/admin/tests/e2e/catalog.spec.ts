import AxeBuilder from '@axe-core/playwright';
import { requireFromApi } from '@mm/test-utils';
import { expect, test, type Page } from '@playwright/test';
import { STORAGE_STATE } from './support/env';

async function blockingViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }));
}

test.describe('catalog (owner)', () => {
  test.use({ storageState: STORAGE_STATE.owner });

  test('adds a subcategory from the tree', async ({ page }) => {
    await page.goto('/categories');
    await expect(page.getByRole('heading', { name: 'Categories', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Actions for Kitchen & Dining' }).click();
    await page.getByRole('menuitem', { name: 'Add subcategory' }).click();
    const dialog = page.getByRole('dialog', { name: 'New subcategory in Kitchen & Dining' });
    await dialog.getByLabel('Name').fill('Lunch Boxes E2E');
    await expect(
      dialog.getByText('mamaandmini.pk/c/kitchen-and-dining/lunch-boxes-e2e'),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Create category' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('/c/kitchen-and-dining/lunch-boxes-e2e')).toBeVisible();
  });

  test('creates a product with sizes, then publishes it', async ({ page }) => {
    const sku = `E2E${Date.now().toString(36).toUpperCase()}`;
    await page.goto('/products/new');

    // Validation runs before anything is sent, and the summary takes focus.
    await page.getByRole('button', { name: 'Save draft' }).click();
    const summary = page.getByRole('alert').filter({ hasText: 'Please fix these before saving' });
    await expect(summary).toBeFocused();
    await expect(summary.getByRole('link', { name: 'Name: Enter a product name' })).toBeVisible();

    await page.getByLabel('Name', { exact: true }).fill('E2E Bamboo Bib');
    // Fixing a field updates the summary without moving focus away from it.
    await expect(summary.getByRole('link', { name: /^Name:/ })).toHaveCount(0);
    await expect(page.getByLabel('Name', { exact: true })).toBeFocused();

    await page.getByLabel('Category').selectOption({ label: '— Baby Care' });
    await page
      .getByRole('switch', { name: 'This product comes in options like size or colour' })
      .click();
    await page.getByLabel('Option 1').fill('Colour');
    await page.getByLabel('Values').fill('Blush, Mint');
    await page.getByLabel('Values').blur();

    const skus = page.getByLabel('SKU');
    await expect(skus).toHaveCount(2);
    await skus.nth(0).fill(`${sku}-BLUSH`);
    await skus.nth(1).fill(`${sku}-MINT`);
    await page.getByLabel('Price (Rs)', { exact: true }).nth(0).fill('650');
    await page.getByLabel('Price (Rs)', { exact: true }).nth(1).fill('650');
    await page.getByLabel('Opening stock').nth(0).fill('10');
    await page.getByRole('button', { name: 'Save draft' }).click();

    await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { name: /E2E Bamboo Bib/ })).toBeVisible();
    await expect(page.getByText('Draft', { exact: true })).toBeVisible();
    await expect(page.getByText('10 on hand')).toBeVisible();

    await page.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('Live: customers can find and buy it.')).toBeVisible();

    await page.goto(`/products?q=${sku}`);
    const row = page.getByRole('row', { name: /E2E Bamboo Bib/ });
    await expect(row).toContainText(`${sku}-BLUSH`);
    await expect(row).toContainText('Rs 650');
    await expect(row).toContainText('Live');
  });

  test('adds, describes and reorders product photos', async ({ page }) => {
    // Uploads and image processing take a few seconds, more on CI runners.
    test.slow();
    type Sharp = (options: object) => { png(): { toBuffer(): Promise<Buffer> } };
    const sharp = requireFromApi<Sharp>('sharp');
    const photo = (r: number, g: number, b: number) =>
      sharp({ create: { width: 800, height: 600, channels: 3, background: { r, g, b } } })
        .png()
        .toBuffer();
    const sku = `PHOTO${Date.now().toString(36).toUpperCase()}`;

    await page.goto('/products/new');
    await page.getByLabel('Name', { exact: true }).fill('E2E Photo Bib');
    await page.getByLabel('Category').selectOption({ label: '— Baby Care' });
    await page.getByLabel('SKU').fill(sku);
    await page.getByLabel('Price (Rs)', { exact: true }).fill('450');
    await expect(page.getByText('Save the draft first, then add photos here.')).toBeVisible();
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);

    await page.getByLabel('Add product photos').setInputFiles([
      { name: 'blush.png', mimeType: 'image/png', buffer: await photo(239, 86, 117) },
      { name: 'mint.png', mimeType: 'image/png', buffer: await photo(99, 197, 174) },
    ]);
    const photos = page.getByRole('img', { name: 'E2E Photo Bib' });
    await expect(photos).toHaveCount(2, { timeout: 15_000 });
    await expect(page.getByText('Main photo')).toBeVisible();

    const second = page.getByLabel('Description for screen readers').nth(1);
    await second.fill('Mint bib laid flat');
    await second.press('Enter');
    await expect(page.getByRole('img', { name: 'Mint bib laid flat' })).toBeVisible();
    await page.getByRole('button', { name: 'Make main' }).click();
    await expect(page.getByLabel('Description for screen readers').first()).toHaveValue(
      'Mint bib laid flat',
    );
    await expect(page.getByText('Saving changes…')).toBeHidden();

    // After a reload the order holds and the images really load (storage CSP and CORS work).
    await page.reload();
    const main = page.getByRole('img', { name: 'Mint bib laid flat' });
    await expect(main).toBeVisible();
    await expect
      .poll(() => main.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
      .toBeGreaterThan(0);
    await expect(page.getByLabel('Description for screen readers').first()).toHaveValue(
      'Mint bib laid flat',
    );

    await page.getByLabel('Add product photos').setInputFiles({
      name: 'not-a-photo.png',
      mimeType: 'image/png',
      buffer: Buffer.from('definitely not an image'),
    });
    await expect(page.getByText("This file isn't a photo we can read")).toBeVisible({
      timeout: 15_000,
    });

    await page.goto(`/products?q=${sku}`);
    const thumbnail = page.getByRole('row', { name: /E2E Photo Bib/ }).locator('img');
    await expect(thumbnail).toBeVisible();
  });

  for (const path of ['/products', '/products/new', '/categories']) {
    for (const width of [390, 1280]) {
      test(`${path} has no serious WCAG 2.2 AA violations or overflow at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        expect(await blockingViolations(page)).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }
});

test.describe('catalog (viewer)', () => {
  test.use({ storageState: STORAGE_STATE.viewer });

  test('can browse products and categories but not change them', async ({ page }) => {
    await page.goto('/products');
    await expect(page.getByRole('heading', { name: 'Products', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'New product' })).toHaveCount(0);
    await page.goto('/categories');
    await expect(page.getByRole('button', { name: /^Actions for/ })).toHaveCount(0);
    await page.goto('/products/new');
    await expect(page).toHaveURL(/\/products$/);
  });
});
