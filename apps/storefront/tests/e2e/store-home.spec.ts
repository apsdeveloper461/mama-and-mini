import { expect, test, type Page } from '@playwright/test';
import { StoreAdmin } from './support/store-admin';

/** Unique per attempt, so a retried run never collides with its own earlier products. */
const run = Date.now().toString(36).toUpperCase();

/** The storefront refreshes when the API asks it to; give that request a moment to land. */
async function expectSoon(page: Page, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await page.reload();
    await check();
  }).toPass({ timeout: 15_000, intervals: [250, 500, 1_000] });
}

test.describe('homepage with a stocked catalog', () => {
  test.describe.configure({ mode: 'serial' });

  let admin: StoreAdmin;
  let toys: string;
  const swaddle = `Muslin swaddle ${run}`;
  const rattle = `Wooden rattle ${run}`;

  test.beforeAll(async () => {
    admin = await StoreAdmin.signIn();
    toys = await admin.categoryId('mini-world/toys-and-games');
    await admin.publishProduct({
      title: swaddle,
      sku: `SWADDLE-${run}`,
      categoryId: toys,
      priceMinor: 1_450_00,
      salePriceMinor: 1_160_00,
      stock: 4,
      isPopular: true,
    });
    await admin.publishProduct({
      title: rattle,
      sku: `RATTLE-${run}`,
      categoryId: toys,
      priceMinor: 850_00,
      stock: 6,
    });
    await admin.call('PUT', '/v1/admin/settings/trust-claims', {
      cashOnDelivery: true,
      openAndCheck: false,
      easyReturns: true,
      nationwideDelivery: false,
      whatsappSupport: false,
      customerPhotos: false,
    });
  });

  test('shows bestsellers and under Rs 999 with honest prices and badges', async ({ page }) => {
    await page.goto('/');
    const bestsellers = page.getByRole('region', { name: 'Bestsellers moms love' });
    await expectSoon(page, () =>
      expect(bestsellers.getByRole('link', { name: swaddle })).toBeVisible(),
    );
    const card = bestsellers.getByRole('article').filter({ hasText: swaddle });
    await expect(card.getByText('Sale −20%')).toBeVisible();
    await expect(card.getByText('Rs 1,160')).toBeVisible();
    await expect(card.locator('s')).toHaveText(/Rs 1,450/);
    await expect(card.getByRole('link', { name: swaddle })).toHaveAttribute(
      'href',
      /^\/p\/muslin-swaddle-/,
    );

    const deals = page.getByRole('region', { name: 'Little prices, big smiles' });
    await expect(deals.getByRole('link', { name: rattle })).toBeVisible();
    await expect(deals.getByRole('link', { name: swaddle })).toHaveCount(0);
  });

  test('shows the trust claims staff confirmed', async ({ page }) => {
    await page.goto('/');
    const strip = page.getByRole('region', { name: 'Why shop with Mama & Mini' });
    await expectSoon(page, () => expect(strip.getByText('7-day easy returns')).toBeVisible());
    await expect(strip.getByText('Cash on Delivery')).toBeVisible();
  });

  test('product rows fit phones without sideways scrolling of the page', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Bestsellers moms love' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('a newly published product appears without waiting for the timer', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Bestsellers moms love' })).toBeVisible();
    const cups = `Stacking cups ${run}`;
    await admin.publishProduct({
      title: cups,
      sku: `CUPS-${run}`,
      categoryId: toys,
      priceMinor: 1_200_00,
      stock: 3,
      isPopular: true,
    });
    await expectSoon(page, () =>
      expect(
        page
          .getByRole('region', { name: 'Bestsellers moms love' })
          .getByRole('link', { name: cups }),
      ).toBeVisible(),
    );
  });

  test('the announcement bar links, closes and stays closed', async ({ page }) => {
    const text = `Free delivery over Rs 3,000 ${run}`;
    await admin.call('PUT', '/v1/admin/content/announcement', {
      enabled: true,
      text,
      href: '/delivery',
    });
    await page.goto('/');
    const bar = page.getByRole('region', { name: 'Announcement' });
    await expectSoon(page, () => expect(bar.getByRole('link', { name: text })).toBeVisible());
    await expect(bar.getByRole('link', { name: text })).toHaveAttribute('href', '/delivery');

    await bar.getByRole('button', { name: 'Close announcement' }).click();
    await expect(bar).toBeHidden();
    await page.reload();
    await expect(page.getByRole('region', { name: 'Announcement' })).toBeHidden();

    await admin.call('PUT', '/v1/admin/content/announcement', {
      enabled: false,
      text: '',
      href: '',
    });
  });
});

test('refresh requests need the shared signature', async ({ request }) => {
  const unsigned = await request.post('/api/revalidate', { data: { tags: ['home'] } });
  expect(unsigned.status()).toBe(401);
  const forged = await request.post('/api/revalidate', {
    data: { tags: ['home'] },
    headers: { 'x-mm-timestamp': String(Date.now()), 'x-mm-signature': 'a'.repeat(64) },
  });
  expect(forged.status()).toBe(401);
});
