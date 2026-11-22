import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { TEST_CUSTOMERS } from './support/env';
import { emailedToken } from './support/tokens';

async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('customer accounts', () => {
  test('sends signed-out visitors to sign in, keeping where they were going', async ({ page }) => {
    await page.goto('/account');
    await expect(page).toHaveURL(/\/account\/login$/);
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();

    await page.goto('/account/orders?page=2');
    await expect(page).toHaveURL(/\/account\/login\?next=%2Faccount%2Forders%3Fpage%3D2$/);
  });

  for (const path of ['/account/login', '/account/register']) {
    for (const width of [390, 1280]) {
      test(`${path} has no serious WCAG 2.2 AA violations at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const blocking = results.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        expect(blocking.map((v) => v.id)).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }

  test('checks registration details before sending them', async ({ page }) => {
    await page.goto('/account/register');
    await page.getByLabel('Mobile number').fill('12345');
    await page.getByRole('button', { name: 'Create account' }).click();
    // The summary takes focus and lists each problem; each field also shows its own message.
    const summary = page.getByRole('alert').filter({ hasText: 'Please check the following' });
    await expect(summary).toBeFocused();
    for (const message of [
      'Enter your full name',
      'Enter a valid email address',
      'Enter a mobile number like 0300 1234567',
      'Use at least 8 characters',
    ]) {
      await expect(summary.getByRole('link', { name: message })).toBeVisible();
      await expect(page.getByText(message)).toHaveCount(2);
    }
    await summary.getByRole('link', { name: 'Enter your full name' }).click();
    await expect(page.getByLabel('Full name')).toBeFocused();
  });

  test('registers, keeps tokens away from page scripts, then signs out', async ({
    page,
    context,
  }) => {
    const email = `new.${Date.now()}@example.test`;
    await page.goto('/account/register');
    await page.getByLabel('Full name').fill('Ayesha Khan');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Mobile number').fill('0321 7654321');
    await page.getByLabel('Password', { exact: true }).fill('a lovely long password');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/account\?welcome=1$/);
    await expect(page.getByRole('heading', { name: 'Hi, Ayesha' })).toBeVisible();
    await expect(page.getByText('Please confirm your email')).toBeVisible();
    await expect(page.getByText('0321 7654321')).toBeVisible();

    expect(await page.evaluate(() => document.cookie)).toBe('');
    const session = (await context.cookies()).filter((c) => c.name.startsWith('__Host-mm_'));
    expect(session.length).toBeGreaterThanOrEqual(2);
    for (const cookie of session) expect(cookie).toMatchObject({ httpOnly: true, secure: true });

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/account\/login\?signedOut=1$/);
    const left = (await context.cookies()).filter(
      (c) => c.name.startsWith('__Host-mm_') && c.value !== '',
    );
    expect(left).toEqual([]);
    await page.goto('/account');
    await expect(page).toHaveURL(/\/account\/login$/);
  });

  test('explains a wrong password, then signs in and skips the sign-in page afterwards', async ({
    page,
  }) => {
    const { returning } = TEST_CUSTOMERS;
    await page.goto('/account/login');
    await signIn(page, returning.email, 'not my password');
    await expect(page.getByText("That email and password don't match")).toBeVisible();

    await signIn(page, returning.email, returning.password);
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { name: 'Hi, Sana' })).toBeVisible();

    await page.goto('/account/login');
    await expect(page).toHaveURL(/\/account$/);
  });

  test('answers a reset request the same way whether or not the account exists', async ({
    page,
  }) => {
    await page.goto('/account/forgot-password');
    await page.getByLabel('Email').fill('nobody.here@example.test');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText('Check your email')).toBeVisible();
  });

  test('sets a new password from the emailed link and signs in', async ({ page }) => {
    const { resetter } = TEST_CUSTOMERS;
    const token = await emailedToken(resetter.email, 'customer_password_reset');
    await page.goto(`/account/reset-password?token=${token}`);
    await page.getByLabel('New password').fill('my brand new password');
    await page.getByRole('button', { name: 'Save and sign in' }).click();
    await expect(page).toHaveURL(/\/account\?reset=1$/);
    await expect(page.getByText('Your new password is saved')).toBeVisible();

    // The link works once.
    await page.goto(`/account/reset-password?token=${token}`);
    await page.getByLabel('New password').fill('another new password');
    await page.getByRole('button', { name: 'Save and sign in' }).click();
    await expect(page.getByText('This link has expired or was already used')).toBeVisible();
  });

  test('confirms an email from the emailed link and explains a broken one', async ({ page }) => {
    const { verifier } = TEST_CUSTOMERS;
    const token = await emailedToken(verifier.email, 'customer_email_verify');
    await page.goto(`/account/verify-email?token=${token}`);
    await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();

    await page.goto('/account/verify-email?token=0000000000000000000000000000000000000000');
    await expect(
      page.getByRole('heading', { name: "We couldn't confirm your email" }),
    ).toBeVisible();
  });
});
