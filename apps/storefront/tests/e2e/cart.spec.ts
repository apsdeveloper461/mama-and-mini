import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { TEST_CUSTOMERS } from './support/env';
import { StoreAdmin } from './support/store-admin';

const expect = baseExpect.configure({ timeout: 12_000 });
const run = `c${Math.random().toString(36).slice(2, 10)}`;
const blanket = `Fleece blanket ${run}`;
const bib = `Bamboo bib ${run}`;

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => ({
      id: violation.id,
      targets: violation.nodes.map((node) => node.target.join(' ')),
    }));
}

async function addFromProductPage(page: Page, slug: string) {
  await page.goto(`/p/${slug}`);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  const added = page.getByRole('dialog', { name: 'Added to your cart' });
  await expect(added).toBeVisible();
  return added;
}

test.describe('cart', () => {
  test.describe.configure({ mode: 'serial' });
  test.slow();

  let blanketSlug: string;
  let bibSlug: string;

  test.beforeAll(async () => {
    const admin = await StoreAdmin.signIn();
    const baby = await admin.categoryId('mini-world/baby-care');
    blanketSlug = await admin.publishProduct({
      title: blanket,
      sku: `BLANKET-${run}`.toUpperCase(),
      categoryId: baby,
      priceMinor: 1_800_00,
      salePriceMinor: 1_500_00,
      stock: 2,
    });
    bibSlug = await admin.publishProduct({
      title: bib,
      sku: `BIB-${run}`.toUpperCase(),
      categoryId: baby,
      priceMinor: 450_00,
      stock: 20,
    });
  });

  test('adds from the product page, shows the mini-cart and counts in the header', async ({
    page,
  }) => {
    const added = await addFromProductPage(page, blanketSlug);
    await expect(added.getByText(`${blanket} is in your cart.`)).toBeVisible();
    // While the mini-cart is open the page behind it is hidden from screen readers.
    await added.getByRole('button', { name: 'Keep shopping' }).click();
    await expect(added).toBeHidden();
    await page.getByRole('link', { name: 'Cart, 1 item' }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByRole('link', { name: blanket })).toBeVisible();
    await expect(page.getByText('Subtotal (1 item)')).toBeVisible();
  });

  test("changes quantities up to what's in stock, and removes with undo", async ({ page }) => {
    // Each test starts with a fresh browser: two blankets is all there is.
    await addFromProductPage(page, blanketSlug);
    await addFromProductPage(page, blanketSlug);
    await addFromProductPage(page, bibSlug);
    await page.goto('/cart');

    const more = page.getByRole('button', { name: `Increase quantity of ${blanket}` });
    await expect(more).toBeDisabled();
    await page.getByRole('button', { name: `Increase quantity of ${bib}` }).click();
    await expect(page.getByText('Subtotal (4 items)')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cart, 4 items' })).toBeVisible();

    await page.getByRole('button', { name: `Remove ${bib}` }).click();
    await expect(page.getByText(`${bib} removed`)).toBeVisible();
    await expect(page.getByRole('link', { name: bib })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('link', { name: bib })).toBeVisible();

    // The cart is remembered on this device.
    await page.reload();
    await expect(page.getByText('Subtotal (4 items)')).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });

  test('on phones the buy button follows the shopper down the page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/p/${bibSlug}`);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const sticky = page.locator('div.fixed').filter({ hasText: bib }).getByRole('button', {
      name: 'Add to cart',
    });
    await expect(sticky).toBeVisible();
    await sticky.click();
    await expect(page.getByRole('dialog', { name: 'Added to your cart' })).toBeVisible();
  });

  test('an empty cart suggests where to start', async ({ page, context }) => {
    await context.clearCookies();
    await page.goto('/cart');
    await expect(page.getByText('Your cart is waiting for something lovely')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Start shopping' })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });

  test("a guest's cart comes along when they sign in", async ({ page, context }) => {
    await context.clearCookies();
    await addFromProductPage(page, bibSlug);
    const { shopper } = TEST_CUSTOMERS;
    await page.goto('/account/login');
    await page.getByLabel('Email', { exact: true }).fill(shopper.email);
    await page.getByLabel('Password', { exact: true }).fill(shopper.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/account$/);

    await page.goto('/cart');
    await expect(page.getByRole('link', { name: bib })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cart, 1 item' })).toBeVisible();
  });
});
