import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { StoreAdmin } from './support/store-admin';

/** Results arrive by navigation; allow for a busy CI machine. */
const expect = baseExpect.configure({ timeout: 12_000 });

/** A word only this attempt's products contain, so searches see exactly them. */
const run = `k${Math.random().toString(36).slice(2, 10)}`;
const spatula = `Silicone spatula ${run}`;
const tray = `Baking tray ${run}`;
const lunchBox = `Lunch box ${run}`;

async function seriousViolations(page: Page) {
  await page.evaluate(() =>
    document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible')),
  );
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

/** Titles of the cards on the page, in order. */
const cardTitles = (page: Page) =>
  page.getByRole('article').getByRole('heading', { level: 3 }).allInnerTexts();

test.describe('listings, filters and search', () => {
  test.describe.configure({ mode: 'serial' });
  // Filters and sorting are navigations; give them room when the machine is busy.
  test.use({ navigationTimeout: 20_000 });
  test.slow();

  let admin: StoreAdmin;

  test.beforeAll(async () => {
    admin = await StoreAdmin.signIn();
    const baking = await admin.categoryId('kitchen-and-dining/cooking-and-baking');
    const storage = await admin.categoryId('kitchen-and-dining/food-storage-and-containers');
    await admin.publishProduct({
      title: spatula,
      sku: `SPATULA-${run}`.toUpperCase(),
      categoryId: baking,
      priceMinor: 650_00,
      stock: 5,
    });
    await admin.publishProduct({
      title: tray,
      sku: `TRAY-${run}`.toUpperCase(),
      categoryId: baking,
      priceMinor: 1_800_00,
      salePriceMinor: 1_500_00,
      stock: 3,
    });
    await admin.publishProduct({
      title: lunchBox,
      sku: `LUNCH-${run}`.toUpperCase(),
      categoryId: storage,
      priceMinor: 2_800_00,
      stock: 0,
      ageGroups: ['little_kids'],
    });
  });

  test('a category page lists everything below it, with subcategory chips', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/c/kitchen-and-dining');
    await expect(page.getByRole('heading', { level: 1, name: 'Kitchen & Dining' })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Home' }),
    ).toBeVisible();
    const chips = page.getByRole('navigation', { name: 'Subcategories' });
    await expect(chips.getByRole('link', { name: /Cooking & Baking/ })).toHaveAttribute(
      'href',
      '/c/kitchen-and-dining/cooking-and-baking',
    );
    for (const title of [spatula, tray, lunchBox]) {
      await expect(page.getByRole('link', { name: title })).toBeVisible();
    }
    expect(await seriousViolations(page)).toEqual([]);
  });

  test('desktop filters apply straight away and come off with their chip', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/search?q=${run}`);
    await expect(page.getByText('3 products')).toBeVisible();

    const filters = page.getByRole('complementary', { name: 'Filters' });
    await filters.getByText('In stock only').click();
    await expect(page).toHaveURL(/stock=1/);
    await expect(page.getByRole('link', { name: lunchBox })).toHaveCount(0);
    await expect(page.getByText('2 products')).toBeVisible();

    await page.getByRole('link', { name: 'In stock (remove)' }).click();
    await expect(page).not.toHaveURL(/stock=1/);
    await expect(page.getByRole('link', { name: lunchBox })).toBeVisible();
  });

  test('sorting keeps sold-out items last', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/search?q=${run}`);
    await page.getByLabel('Sort by').selectOption('price_desc');
    await expect(page).toHaveURL(/sort=price_desc/);
    await expect.poll(() => cardTitles(page)).toEqual([tray, spatula, lunchBox]);
  });

  test('on phones, filters gather in a sheet with a live count', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/search?q=${run}`);
    await page.getByRole('button', { name: 'Filter', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Filter' });
    await expect(sheet.getByRole('button', { name: 'Show 3 products' })).toBeVisible();
    await sheet.getByText('On sale').click();
    await expect(sheet.getByRole('button', { name: 'Show 1 product' })).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);

    await sheet.getByRole('button', { name: 'Show 1 product' }).click();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/sale=1/);
    await expect.poll(() => cardTitles(page)).toEqual([tray]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('search forgives typos and suggests as you type', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/search?q=spatual');
    await expect(page.getByRole('link', { name: spatula })).toBeVisible();

    const box = page.getByRole('banner').getByRole('combobox');
    await box.fill(`spatu ${run}`);
    const suggestions = page.getByRole('listbox', { name: 'Search suggestions' });
    await expect(suggestions.getByRole('option', { name: new RegExp(spatula) })).toBeVisible();
    await box.press('ArrowDown');
    await expect(box).toHaveAttribute('aria-activedescendant', /.+/);
    await box.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/p/silicone-spatula-${run}$`));
  });

  test('shop by age, deals and helpful empty states', async ({ page }) => {
    await page.goto('/age/little-kids');
    await expect(page.getByRole('heading', { level: 1, name: 'Little Kids' })).toBeVisible();
    await expect(page.getByRole('link', { name: lunchBox })).toBeVisible();
    const other = page.getByRole('navigation', { name: 'Subcategories' });
    await expect(other.getByRole('link', { name: /Toddler/ })).toHaveAttribute(
      'href',
      '/age/toddler',
    );

    await page.goto('/collections/under-rs-999');
    await expect(page.getByRole('link', { name: spatula })).toBeVisible();
    await expect(page.getByRole('link', { name: tray })).toHaveCount(0);

    await page.goto(`/search?q=${run}&price=9000000-`);
    await expect(page.getByRole('heading', { name: 'No matches for these filters' })).toBeVisible();
    await page.getByRole('link', { name: 'Clear all filters' }).click();
    await expect(page.getByText('3 products')).toBeVisible();

    expect((await page.goto('/collections/no-such-deal'))?.status()).toBe(404);
    expect((await page.goto('/c/kitchen-and-dining/no-such-shelf'))?.status()).toBe(404);
  });

  test('a renamed category keeps its old address working', async ({ page }) => {
    // Found by name: a retried attempt sees the slug the first attempt gave it.
    const { data } = await admin.call<{ data: Array<{ id: string; name: string; path: string }> }>(
      'GET',
      '/v1/admin/categories',
    );
    const serveware = data.find((category) => category.name === 'Serveware & Tea Time')!;
    await admin.call('PATCH', `/v1/admin/categories/${serveware.id}`, { slug: `tea-time-${run}` });
    await page.goto(`/c/${serveware.path}`);
    await expect(page).toHaveURL(new RegExp(`/c/kitchen-and-dining/tea-time-${run}$`));
    // The title's letters are split for their animation; its accessible name is the plain name.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Serveware & Tea Time', exact: true }),
    ).toBeVisible();
  });
});
