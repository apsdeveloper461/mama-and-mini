import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { uniqueSku } from './support/catalog';
import { STORAGE_STATE } from './support/env';

test.describe('product import (owner)', () => {
  test.use({ storageState: STORAGE_STATE.owner });

  test('maps columns and categories, checks the file and imports drafts', async ({ page }) => {
    test.slow();
    const sku = uniqueSku('IMP');
    // Unique per run: category choices are saved for future imports (and retries).
    const section = `Garden ${sku}`;
    const csv = [
      'Item Code,Product Name,Section,MRP,Qty',
      `${sku}-1,E2E Imported Mug,Home & Living,"1,200",6`,
      `${sku}-2,E2E Imported Trowel,${section},850,3`,
      `${sku}-3,E2E Broken Row,Home & Living,ask,1`,
    ].join('\n');

    await page.goto('/import');
    await page
      .getByLabel('Import file')
      .setInputFiles({ name: 'hhc-export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page).toHaveURL(/\/import\/[0-9a-f-]{36}$/, { timeout: 15_000 });

    // Columns were guessed from the headers.
    await expect(page.getByLabel('SKU', { exact: true })).toHaveValue('Item Code');
    await expect(page.getByLabel('Price (Rs)', { exact: true })).toHaveValue('MRP');
    await expect(page.getByText('e.g. 1,200')).toBeVisible();

    // The wizard fits a phone screen too (polled: the sidebar animates its width on resize).
    await page.setViewportSize({ width: 390, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
      .toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 1280, height: 900 });

    // The unknown supplier section gets a store category.
    await page.getByLabel(section).selectOption({ label: '— Home Décor' });
    await page.getByRole('button', { name: 'Save categories' }).click();
    await expect(page.getByText('Categories saved for this and future imports')).toBeVisible();

    await page.getByRole('button', { name: 'Check the file' }).click();
    const problems = page.getByRole('region', { name: 'Check' });
    await expect(problems.getByText('new products')).toBeVisible();
    await expect(problems.getByText(`Row 4 · ${sku}-3`)).toBeVisible();
    await expect(problems.getByText('Price "ask" is not an amount')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download problems (CSV)' })).toBeVisible();

    await page.getByRole('button', { name: 'Import 2 products' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Start import' }).click();
    await expect(page.getByText('Import finished').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('2 new drafts and 0 updates')).toBeVisible();

    await page.goto(`/products?q=${sku}`);
    await expect(page.getByRole('row', { name: /E2E Imported Mug/ })).toContainText('Draft');
    await expect(page.getByRole('row', { name: /E2E Imported Trowel/ })).toBeVisible();
  });

  for (const width of [390, 1280]) {
    test(`/import has no serious WCAG 2.2 AA violations or overflow at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/import');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blocking = results.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }));
      expect(blocking).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('product import (viewer)', () => {
  test.use({ storageState: STORAGE_STATE.viewer });

  test('is not available without the import permission', async ({ page }) => {
    await page.goto('/import');
    await expect(page).toHaveURL(/\/products$/);
  });
});
