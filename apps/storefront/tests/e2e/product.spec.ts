import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { StoreAdmin } from './support/store-admin';

const expect = baseExpect.configure({ timeout: 12_000 });

/** Unique per attempt so a retry never collides with its own earlier products. */
const run = `p${Math.random().toString(36).slice(2, 10)}`;
const romperTitle = `Cotton romper ${run}`;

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

test.describe('product page', () => {
  test.describe.configure({ mode: 'serial' });
  test.slow();

  let admin: StoreAdmin;
  let romper: string;

  test.beforeAll(async () => {
    admin = await StoreAdmin.signIn();
    const wear = await admin.categoryId('mini-world/kids-and-baby-wear/newborn-wear');
    const created = await admin.call<{ id: string; version: number }>(
      'POST',
      '/v1/admin/products',
      {
        title: romperTitle,
        primaryCategoryId: wear,
        ageGroups: ['newborn'],
        description: 'Soft, breathable cotton for warm days.\n\n- Machine washable\n- Snap buttons',
        options: [{ name: 'Size', values: ['0-3M', '3-6M'] }],
        variants: [
          {
            sku: `ROMPER-S-${run}`.toUpperCase(),
            priceMinor: 1_200_00,
            salePriceMinor: 999_00,
            optionValues: { Size: '0-3M' },
            initialStock: 2,
          },
          {
            sku: `ROMPER-M-${run}`.toUpperCase(),
            priceMinor: 1_400_00,
            optionValues: { Size: '3-6M' },
            initialStock: 0,
          },
        ],
      },
    );
    const published = await admin.call<{ slug: string }>(
      'POST',
      `/v1/admin/products/${created.id}/publish`,
      { expectedVersion: created.version },
    );
    romper = published.slug;
  });

  test('shows honest prices and stock for each choice', async ({ page }) => {
    await page.goto(`/p/${romper}`);
    await expect(page.getByRole('heading', { level: 1, name: romperTitle })).toBeVisible();
    // Nothing chosen yet: the lowest price, and a prompt to choose.
    await expect(page.getByText('From', { exact: true }).first()).toBeVisible();
    // Adding before choosing asks for the choice instead.
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Choose a size first.' })).toBeVisible();

    await page.getByText('3-6M').click();
    await expect(page.getByText('Out of stock')).toBeVisible();
    await page.getByText('0-3M').click();
    await expect(page.getByText('Only 2 left')).toBeVisible();
    await expect(page.getByText('You save Rs 201 (17%)')).toBeVisible();
    await expect(page.getByText('Size: 0-3M')).toBeVisible();

    await expect(page.getByRole('listitem').filter({ hasText: 'Machine washable' })).toBeVisible();
    await page.getByRole('button', { name: 'Details' }).click();
    await expect(page.getByText('Newborn (0–12 months)')).toBeVisible();
  });

  test('tells search engines what the product is', async ({ page }) => {
    await page.goto(`/p/${romper}`);
    const data = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((scripts) => scripts.map((script) => JSON.parse(script.textContent ?? '{}')));
    const product = data.find((item) => item['@type'] === 'Product');
    expect(product).toMatchObject({
      name: romperTitle,
      offers: { '@type': 'AggregateOffer', lowPrice: '999.00', priceCurrency: 'PKR' },
    });
    expect(data.find((item) => item['@type'] === 'BreadcrumbList')).toBeTruthy();
    await expect(page).toHaveTitle(new RegExp(romperTitle));

    const sitemap = await page.request.get('/sitemap.xml');
    expect(await sitemap.text()).toContain(`/p/${romper}`);
  });

  test('remembers the delivery city', async ({ page }) => {
    await page.goto(`/p/${romper}`);
    const city = page.getByLabel('Deliver to');
    await city.selectOption({ label: 'Lahore' });
    // Either the real fee (once the checkout tests switch Lahore's zone on) or, before that, the
    // honest "confirmed at checkout": never a guessed fee.
    const answer = page.getByText(
      /^(Delivery to Lahore: 2–4 days · Rs 200|We deliver to Lahore. The delivery fee and time are confirmed at checkout.)/,
    );
    await expect(answer).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Deliver to')).toHaveValue(/.+/);
    await expect(answer).toBeVisible();
  });

  test('is usable on phones and passes accessibility checks', async ({ page }) => {
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/p/${romper}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `overflow at ${width}px`).toBeLessThanOrEqual(0);
      expect(await seriousViolations(page)).toEqual([]);
    }
  });

  test('cards lead to the product, and missing or archived products go somewhere useful', async ({
    page,
  }) => {
    await page.goto(`/search?q=${run}`);
    await page.getByRole('link', { name: romperTitle }).click();
    await expect(page).toHaveURL(new RegExp(`/p/${romper}$`));

    expect((await page.goto('/p/no-such-product'))?.status()).toBe(404);

    const { data } = await admin.call<{ data: Array<{ id: string }> }>(
      'GET',
      `/v1/admin/products?q=${encodeURIComponent(run)}`,
    );
    const detail = await admin.call<{ version: number }>(
      'GET',
      `/v1/admin/products/${data[0]!.id}`,
    );
    await admin.call('POST', `/v1/admin/products/${data[0]!.id}/archive`, {
      expectedVersion: detail.version,
    });
    await expect(async () => {
      await page.goto(`/p/${romper}`);
      await expect(page).toHaveURL(/\/c\/mini-world\/kids-and-baby-wear\/newborn-wear$/);
    }).toPass({ timeout: 15_000 });
  });
});
