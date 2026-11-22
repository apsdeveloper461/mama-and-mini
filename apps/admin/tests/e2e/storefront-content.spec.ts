import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { STORAGE_STATE } from './support/env';

test.describe('storefront content (owner)', () => {
  test.use({ storageState: STORAGE_STATE.owner });
  // Both tests change the same two store settings.
  test.describe.configure({ mode: 'serial' });

  test('switches trust claims on, explaining what each one promises', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Trust claims' })).toBeVisible();
    const save = page.getByRole('button', { name: 'Save changes' });
    await expect(save).toBeDisabled();
    await expect(page.getByText('No unsaved changes.')).toBeVisible();

    const cod = page.getByRole('switch', { name: 'Cash on Delivery' });
    await expect(page.getByText(/Only when: Every order can be paid in cash/)).toBeVisible();
    const wasOn = (await cod.getAttribute('aria-checked')) === 'true';
    await cod.click();
    await expect(page.getByText(/after you save\./)).toBeVisible();
    await save.click();
    await expect(
      page.getByText('Trust claims saved. The store shows them within a minute.'),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByRole('switch', { name: 'Cash on Delivery' })).toHaveAttribute(
      'aria-checked',
      wasOn ? 'false' : 'true',
    );

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    expect(
      results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  });

  test('writes, previews and switches off the announcement bar', async ({ page }) => {
    await page.goto('/homepage');
    const enable = page.getByRole('switch', { name: 'Show the announcement bar' });
    const message = page.getByLabel('Message');

    // Switching it on without a message is caught before anything is saved.
    if ((await enable.getAttribute('aria-checked')) !== 'true') await enable.click();
    await message.fill('');
    await page.getByRole('button', { name: 'Save changes' }).click();
    const summary = page.getByRole('alert').filter({ hasText: 'Please check the following' });
    await expect(summary).toContainText('Write the announcement before switching it on');

    await message.fill('Eid orders ship until the 28th');
    await page.getByLabel('Link').fill('/collections/eid');
    // The preview shows the bar as customers will see it.
    await expect(page.getByText('Eid orders ship until the 28th')).toBeVisible();
    await expect(page.getByText('30/120 characters')).toBeVisible();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      page.getByText('Announcement saved. It appears in the store within a minute.'),
    ).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Message')).toHaveValue('Eid orders ship until the 28th');
    await page.getByRole('switch', { name: 'Show the announcement bar' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Announcement bar switched off.')).toBeVisible();
  });
});

test.describe('storefront content (viewer)', () => {
  test.use({ storageState: STORAGE_STATE.viewer });

  test('viewers are sent away from settings they cannot change', async ({ page }) => {
    await page.goto('/settings');
    await expect(page).not.toHaveURL(/\/settings$/);
    await page.goto('/homepage');
    await expect(page).not.toHaveURL(/\/homepage$/);
  });
});
