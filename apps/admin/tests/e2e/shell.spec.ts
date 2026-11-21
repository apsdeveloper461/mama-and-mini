import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { STORAGE_STATE } from './support/env';

const WIDTHS = [320, 390, 768, 1024, 1280, 1440, 1920];

test.describe('admin shell', () => {
  test.use({ storageState: STORAGE_STATE.owner });

  for (const width of WIDTHS) {
    test(`has no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  for (const width of [390, 1100, 1440]) {
    test(`has no serious or critical WCAG 2.2 AA violations at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blocking = results.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }));
      expect(blocking).toEqual([]);
    });
  }

  test('phones get a bottom tab bar with More', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/orders');
    const tabs = page.getByRole('navigation', { name: 'Admin sections' });
    await expect(tabs).toBeVisible();
    await expect(tabs.getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await tabs.getByRole('button', { name: 'More' }).click();
    const sheet = page.getByRole('dialog', { name: 'All sections' });
    await expect(sheet.getByRole('link', { name: 'Audit log' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  test('laptops get an icon rail and wide screens a labelled sidebar', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto('/');
    await expect(page.locator('aside a:visible[href="/orders"]')).toHaveCount(1);
    const railBox = await page.locator('aside').boundingBox();
    expect(railBox!.width).toBeLessThanOrEqual(80);

    await page.setViewportSize({ width: 1440, height: 900 });
    // The sidebar animates its width; wait for it to settle rather than measuring mid-transition.
    await expect
      .poll(async () => (await page.locator('aside').boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual(240);
    const label = page
      .locator('aside a:visible', { hasText: 'Orders' })
      .getByText('Orders', { exact: true });
    await expect(label).toBeVisible();
  });

  test('unknown sections are a 404, known ones show their landing state', async ({ page }) => {
    const missing = await page.goto('/not-a-section');
    expect(missing?.status()).toBe(404);
    await page.goto('/promo-codes');
    await expect(page.getByRole('heading', { name: 'Promo codes' })).toBeVisible();
  });
});

test.describe('admin security headers', () => {
  test('sends a strict, per-request nonce CSP and refuses framing and indexing', async ({
    request,
  }) => {
    const first = await request.get('/login');
    const second = await request.get('/login');
    const csp = first.headers()['content-security-policy'] ?? '';
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain('unsafe-eval');
    expect(second.headers()['content-security-policy']).not.toBe(csp);
    expect(first.headers()['x-frame-options']).toBe('DENY');
    expect(first.headers()['x-robots-tag']).toBe('noindex, nofollow');
    expect(first.headers()['referrer-policy']).toBe('no-referrer');
  });

  test('page scripts carry the nonce from the CSP header', async ({ page }) => {
    const response = await page.goto('/login');
    const nonce = /'nonce-([^']+)'/.exec(response?.headers()['content-security-policy'] ?? '')?.[1];
    expect(nonce).toBeTruthy();
    const scriptNonces = await page.$$eval('script[src]', (scripts) =>
      scripts.map((s) => (s as HTMLScriptElement).nonce),
    );
    expect(scriptNonces.length).toBeGreaterThan(0);
    expect(scriptNonces.every((value) => value === nonce)).toBe(true);
  });
});
