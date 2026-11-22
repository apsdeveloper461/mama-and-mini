import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { TEST_CUSTOMERS } from './support/env';
import { StoreAdmin } from './support/store-admin';

const expect = baseExpect.configure({ timeout: 12_000 });
const run = `o${Math.random().toString(36).slice(2, 10)}`;
const blocks = `Soft stacking blocks ${run}`;
const screenshots = process.env.CHECKOUT_SCREENSHOTS;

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

async function addAndCheckout(page: Page, slug: string) {
  await page.goto(`/p/${slug}`);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  const added = page.getByRole('dialog', { name: 'Added to your cart' });
  await added.getByRole('link', { name: 'View cart' }).click();
  await page.getByRole('link', { name: /^Checkout · / }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
}

async function chooseCity(page: Page, province: string, city: string) {
  await page.getByLabel('Province').selectOption({ label: province });
  await page.getByLabel('City', { exact: true }).selectOption({ label: city });
}

test.describe('cash-on-delivery checkout', () => {
  test.describe.configure({ mode: 'serial' });
  test.slow();

  let slug: string;
  let orderNumber: string;

  test.beforeAll(async () => {
    const admin = await StoreAdmin.signIn();
    // Major cities deliver for Rs 200 (free over Rs 3,000); the rest of Pakistan stays off.
    const shipping = await admin.call<{
      zones: Array<{ id: string; name: string; description: string }>;
    }>('GET', '/v1/admin/shipping');
    const major = shipping.zones.find((zone) => zone.name === 'Major cities')!;
    await admin.call('PUT', `/v1/admin/shipping/zones/${major.id}`, {
      name: major.name,
      description: major.description,
      rate: {
        feeMinor: 200_00,
        freeOverMinor: 3_000_00,
        etaMinDays: 2,
        etaMaxDays: 4,
        isActive: true,
      },
    });
    slug = await admin.publishProduct({
      title: blocks,
      sku: `BLOCKS-${run}`.toUpperCase(),
      categoryId: await admin.categoryId('mini-world/toys-and-games'),
      priceMinor: 1_250_00,
      stock: 6,
    });
  });

  test('a guest places a COD order on a phone and lands on the thank-you page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await addAndCheckout(page, slug);

    // Nothing filled in: one summary lists what's missing.
    await page.getByRole('button', { name: /^Place order/ }).click();
    const summary = page.getByRole('alert').filter({ hasText: 'Please check the following' });
    await expect(summary).toContainText('Enter your full name');
    await expect(summary).toContainText('Choose your city');

    await page.getByLabel('Full name').fill('Ayesha Khan');
    await page.getByLabel('Mobile number').fill('0300 1234567');
    await page.getByLabel('Email').fill('ayesha.e2e@example.test');
    await chooseCity(page, 'Punjab', 'Lahore');
    await expect(
      page.getByText('Standard delivery to Lahore: 2–4 working days · Rs 200'),
    ).toBeVisible();
    await page.getByLabel('Area or neighbourhood').fill('Gulberg III');
    await page.getByLabel('House and street').fill('House 12, Street 4');
    if (screenshots)
      await page.screenshot({ path: `${screenshots}/checkout-390.png`, fullPage: true });
    expect(await seriousViolations(page)).toEqual([]);

    await page.getByRole('button', { name: 'Place order · Rs 1,450' }).click();
    await expect(page).toHaveURL(/\/order\/MM-\d+\/confirmation\?t=/);
    await expect(page.getByRole('heading', { level: 1, name: 'Thank you, Ayesha!' })).toBeVisible();
    orderNumber = page.url().match(/MM-\d+/)![0];
    await expect(page.getByText(`Order ${orderNumber} is placed.`)).toBeVisible();
    await expect(page.getByText('Total to pay on delivery')).toBeVisible();
    await expect(page.getByText('House 12, Street 4')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cart' })).toBeVisible();
    if (screenshots) {
      await page.screenshot({ path: `${screenshots}/confirmation-390.png`, fullPage: true });
    }
    expect(await seriousViolations(page)).toEqual([]);

    // The guest tracks it with the phone they used.
    await page.getByRole('main').getByRole('link', { name: 'Track your order' }).click();
    await expect(page.getByLabel('Order number')).toHaveValue(orderNumber);
    await page.getByLabel('Mobile number used for the order').fill('+92 300 1234567');
    await page.getByRole('button', { name: 'Track order' }).click();
    await expect(page.getByText('Order placed — confirming')).toBeVisible();
    await expect(page.getByText('House 12, Street 4')).toHaveCount(0);
  });

  test("says plainly when a city isn't delivered to yet", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await addAndCheckout(page, slug);
    await chooseCity(page, 'Gilgit-Baltistan', 'Skardu');
    await expect(page.getByText("We can't deliver to Skardu yet.").first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Place order/ })).toBeDisabled();
    if (screenshots)
      await page.screenshot({ path: `${screenshots}/checkout-1280.png`, fullPage: true });
    expect(await seriousViolations(page)).toEqual([]);
  });

  test('tracking refuses the wrong phone', async ({ page }) => {
    await page.goto(`/track?order=${orderNumber}`);
    await page.getByLabel('Mobile number used for the order').fill('0300 7654321');
    await page.getByRole('button', { name: 'Track order' }).click();
    await expect(page.getByText(/couldn't find an order with that number and phone/)).toBeVisible();
  });

  test('a signed-in customer starts with their details filled in', async ({ page }) => {
    const { buyer } = TEST_CUSTOMERS;
    await page.goto('/account/login');
    await page.getByLabel('Email', { exact: true }).fill(buyer.email);
    await page.getByLabel('Password', { exact: true }).fill(buyer.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/account$/);

    await addAndCheckout(page, slug);
    await expect(page.getByLabel('Full name')).toHaveValue(buyer.name);
    await expect(page.getByLabel('Email')).toHaveValue(buyer.email);
    await expect(page.getByRole('link', { name: 'Have an account? Sign in' })).toHaveCount(0);
  });
});
