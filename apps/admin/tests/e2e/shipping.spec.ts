import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { STORAGE_STATE } from './support/env';

const run = Math.random().toString(36).slice(2, 8);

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

test.describe('shipping (owner)', () => {
  test.use({ storageState: STORAGE_STATE.owner });
  test.describe.configure({ mode: 'serial' });

  test('sets a zone rate and switches delivery on', async ({ page }) => {
    await page.goto('/shipping');
    await expect(page.getByRole('heading', { level: 1, name: 'Shipping' })).toBeVisible();
    const zones = page.getByRole('region', { name: 'Delivery zones' });
    const major = zones.getByRole('listitem').filter({ hasText: 'Major cities' });
    await expect(major.getByText('Off')).toBeVisible();

    await zones.getByRole('button', { name: 'Edit Major cities' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit Major cities' });
    await dialog.getByLabel('Delivery fee (Rs)').fill('abc');
    await dialog.getByRole('button', { name: 'Save zone' }).click();
    await expect(dialog.getByRole('alert').first()).toContainText('Use whole rupees');

    await dialog.getByLabel('Delivery fee (Rs)').fill('250');
    await dialog.getByLabel('Free delivery over (Rs)').fill('3000');
    await dialog.getByLabel('Earliest').fill('2');
    await dialog.getByLabel('Latest').fill('4');
    await dialog.getByRole('switch', { name: 'Deliver to this zone' }).click();
    await dialog.getByRole('button', { name: 'Save zone' }).click();
    await expect(page.getByText('Major cities saved: delivering.')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(major.getByText('Delivering')).toBeVisible();
    await expect(major.getByText('Rs 250 · 2–4 days · Free over Rs 3,000')).toBeVisible();
  });

  test('moves a city to another zone, pauses it and adds a new one', async ({ page }) => {
    await page.goto('/shipping');
    const cities = page.getByRole('region', { name: 'Cities' });
    await cities.getByPlaceholder('Find a city').fill('Multan');
    await expect(cities.getByText('1 of')).toBeVisible();

    await cities.getByLabel('Zone for Multan').selectOption({ label: 'Rest of Pakistan' });
    await expect(page.getByText('Multan moved to Rest of Pakistan')).toBeVisible();
    await cities.getByRole('switch', { name: 'Deliver to Multan' }).click();
    await expect(page.getByText('Stopped delivering to Multan')).toBeVisible();
    await page.reload();
    await page.getByPlaceholder('Find a city').fill('Multan');
    await expect(page.getByLabel('Zone for Multan')).toHaveValue(/.+/);
    await expect(page.getByRole('switch', { name: 'Deliver to Multan' })).toHaveAttribute(
      'aria-checked',
      'false',
    );

    const town = `Testpur ${run}`;
    await page.getByRole('button', { name: 'Add city' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a city' });
    await dialog.getByRole('button', { name: 'Add city' }).click();
    await expect(dialog.getByRole('alert').first()).toBeVisible();
    await dialog.getByLabel('City').fill(town);
    await dialog.getByLabel('Province').selectOption({ label: 'Punjab' });
    await dialog.getByRole('button', { name: 'Add city' }).click();
    await expect(page.getByText(`${town} added`)).toBeVisible();
    await page.getByPlaceholder('Find a city').fill(town);
    await expect(page.getByText(town, { exact: true })).toBeVisible();
  });

  for (const width of [390, 1280]) {
    test(`has no serious accessibility issues or overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/shipping');
      await expect(page.getByRole('heading', { level: 1, name: 'Shipping' })).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      if (process.env.SHIPPING_SCREENSHOTS) {
        await page.screenshot({
          path: `${process.env.SHIPPING_SCREENSHOTS}/shipping-${width}.png`,
          fullPage: false,
        });
      }
    });
  }
});

test.describe('shipping (viewer)', () => {
  test.use({ storageState: STORAGE_STATE.viewer });

  test('is only for those who manage shipping', async ({ page }) => {
    await page.goto('/shipping');
    await expect(page).not.toHaveURL(/\/shipping$/);
  });
});
