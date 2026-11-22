import { expect, type Page } from '@playwright/test';

/** A unique, valid SKU for this run. */
export const uniqueSku = (prefix: string) => `${prefix}${Date.now().toString(36).toUpperCase()}`;

/** Creates a simple draft product through the editor and waits for its page. */
export async function createProduct(
  page: Page,
  product: { title: string; sku: string; price: string; openingStock?: string },
): Promise<string> {
  await page.goto('/products/new');
  await page.getByLabel('Name', { exact: true }).fill(product.title);
  await page.getByLabel('Category').selectOption({ label: '— Baby Care' });
  await page.getByLabel('SKU').fill(product.sku);
  await page.getByLabel('Price (Rs)', { exact: true }).fill(product.price);
  if (product.openingStock) await page.getByLabel('Opening stock').fill(product.openingStock);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/products\/[0-9a-f-]{36}$/);
  return page.url().split('/').pop()!;
}
