import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createProduct, uniqueSku } from './support/catalog';
import { STORAGE_STATE } from './support/env';

test.describe('inventory (owner)', () => {
  test.use({ storageState: STORAGE_STATE.owner });

  test('restocks, counts and shows the history of a variant', async ({ page }) => {
    test.slow();
    const sku = uniqueSku('INV');
    await createProduct(page, { title: 'E2E Stock Rattle', sku, price: '350', openingStock: '5' });

    await page.goto(`/inventory?q=${sku}`);
    const row = page.getByRole('row', { name: /E2E Stock Rattle/ });
    await expect(row).toContainText('5');

    await row.getByRole('button', { name: /^Adjust stock for E2E Stock Rattle/ }).click();
    const adjust = page.getByRole('dialog', { name: 'Adjust stock' });
    await adjust.getByLabel('Units to add').fill('3');
    await expect(adjust.getByText('5 → 8 on hand (+3)')).toBeVisible();
    await adjust.getByLabel('Note').fill('HHC delivery, invoice 1042');
    await adjust.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(adjust).toBeHidden();
    await expect(page.getByText(`${sku} now has 8 on hand`)).toBeVisible();
    await expect(row).toContainText('8');

    // A shelf count sets the number found; the ledger records the difference.
    await row.getByRole('button', { name: /^Adjust stock for/ }).click();
    await adjust.getByText('Stock count').click();
    await adjust.getByLabel('Counted on the shelf').fill('7');
    await expect(adjust.getByText('8 → 7 on hand (-1)')).toBeVisible();
    await adjust.getByLabel('Note').fill('Monthly count');
    await adjust.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(adjust).toBeHidden();
    await expect(row).toContainText('7');

    await row.getByRole('button', { name: /^Stock history for/ }).click();
    const history = page.getByRole('dialog', { name: 'Stock history' });
    const entries = history.getByRole('listitem');
    await expect(entries).toHaveCount(3);
    await expect(entries.nth(0)).toContainText('Stock count');
    await expect(entries.nth(0)).toContainText('−1');
    await expect(entries.nth(0)).toContainText('Monthly count');
    await expect(entries.nth(1)).toContainText('Restock');
    await expect(entries.nth(1)).toContainText('+3');
    await expect(entries.nth(2)).toContainText('Opening stock');
  });

  test('refuses to remove more than is on hand', async ({ page }) => {
    const sku = uniqueSku('NEG');
    await createProduct(page, { title: 'E2E Stock Spoon', sku, price: '120', openingStock: '2' });
    await page.goto(`/inventory?q=${sku}`);
    await page.getByRole('button', { name: /^Adjust stock for E2E Stock Spoon/ }).click();
    const adjust = page.getByRole('dialog', { name: 'Adjust stock' });
    await adjust.getByText('Damaged or lost').click();
    await adjust.getByLabel('Units to remove').fill('5');
    await adjust.getByLabel('Note').fill('Dropped');
    await adjust.getByRole('button', { name: 'Save adjustment' }).click();
    await expect(adjust.getByText('Only 2 on hand')).toBeVisible();
  });

  test('exports stock as a CSV download', async ({ page }) => {
    await page.goto('/inventory');
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Export CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^mama-and-mini-inventory-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = await readFile((await file.path())!, 'utf8');
    expect(text).toContain('SKU,Product,Variant,Status,On hand');
  });

  for (const width of [390, 1280]) {
    test(`has no serious WCAG 2.2 AA violations or overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/inventory');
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

test.describe('inventory (viewer)', () => {
  test.use({ storageState: STORAGE_STATE.viewer });

  test('can see stock and history but not adjust', async ({ page }) => {
    await page.goto('/inventory');
    await expect(page.getByRole('heading', { name: 'Inventory', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Adjust stock for/ })).toHaveCount(0);
  });
});
