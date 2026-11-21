import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { API_URL, BFF_KEY_ADMIN, STORAGE_STATE, TEST_ADMINS } from './support/env';
import { signInAs } from './support/session';

test.describe('admin sign-in', () => {
  test('sends signed-out visitors to sign in, keeping where they were going', async ({ page }) => {
    await page.goto('/orders');
    await expect(page).toHaveURL(/\/login\?next=%2Forders$/);
    await expect(page.getByRole('heading', { name: 'Sign in to the admin' })).toBeVisible();
  });

  for (const width of [390, 1280]) {
    test(`sign-in page has no serious WCAG 2.2 AA violations at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 860 });
      await page.goto('/login');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(blocking.map((v) => v.id)).toEqual([]);
    });
  }

  test('validates fields before calling the API', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('not-an-email');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Enter a valid email address')).toBeVisible();
    await expect(page.getByText('Enter your password')).toBeVisible();
  });

  test('shows a clear error for a wrong password, then signs in and returns to the page', async ({
    page,
  }) => {
    const { signer } = TEST_ADMINS;
    await page.goto('/promo-codes');
    await page.getByLabel('Email').fill(signer.email);
    await page.getByLabel('Password', { exact: true }).fill('definitely not the password');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText("That email and password don't match")).toBeVisible();

    await page.getByLabel('Password', { exact: true }).fill(signer.password);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/promo-codes$/);
    await expect(
      page.getByRole('button', { name: new RegExp(`${signer.name}.*account menu`) }),
    ).toBeVisible();
    // Owners are warned when sign-in email codes are switched off (they are, for this test run).
    await expect(page.getByText('Email verification at sign-in is off')).toBeVisible();
  });

  test('signing out ends the session and protects pages again', async ({ page, context }) => {
    const { leaver } = TEST_ADMINS;
    await signInAs(context, 'leaver');
    await page.goto('/');
    await page.getByRole('button', { name: new RegExp(`${leaver.name}.*account menu`) }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login\?signedOut=1$/);
    const cookies = await context.cookies();
    expect(cookies.filter((c) => c.name.startsWith('__Host-mma_') && c.value !== '')).toEqual([]);
    await page.goto('/orders');
    await expect(page).toHaveURL(/\/login\?next=%2Forders$/);
  });

  test('rejects a session the API has revoked, even with cookies present', async ({
    page,
    context,
  }) => {
    await signInAs(context, 'revoked');
    const refresh = (await context.cookies()).find((c) => c.name === '__Host-mma_rt')!.value;
    await fetch(`${API_URL}/v1/admin/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-mm-bff-key': BFF_KEY_ADMIN },
      body: JSON.stringify({ refreshToken: refresh }),
    });
    await page.goto('/orders');
    await expect(page).toHaveURL(/\/login\?expired=1$/);
    const cookies = await context.cookies();
    expect(cookies.filter((c) => c.name.startsWith('__Host-mma_') && c.value !== '')).toEqual([]);
  });
});

test.describe('permissions in the navigation', () => {
  test.use({ storageState: STORAGE_STATE.viewer });

  test('a viewer only sees sections their role can use', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const nav = page.locator('aside');
    await expect(nav.locator('a:visible[href="/orders"]')).toHaveCount(1);
    for (const hidden of ['/team', '/settings', '/import', '/shipping', '/audit-log']) {
      await expect(nav.locator(`a[href="${hidden}"]`)).toHaveCount(0);
    }
    await expect(page.getByText('Email verification at sign-in is off')).toHaveCount(0);
  });
});
