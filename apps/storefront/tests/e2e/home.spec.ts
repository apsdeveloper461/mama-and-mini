import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/** docs/PLAN.md §5.11: no horizontal overflow from 320px to 1920px. */
const WIDTHS = [320, 360, 390, 768, 1024, 1280, 1366, 1440, 1920];

test.describe('homepage', () => {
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

  for (const width of [390, 1280]) {
    test(`has no serious or critical WCAG 2.2 AA violations at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await page.evaluate(() =>
        document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible')),
      );
      // Contrast is judged on the settled page: wait for the hero's fade-in (and any other finite
      // animation) to end, or axe can catch text mid-fade and report it as too light.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            // Time-based ones only: scroll-driven animations (the heading highlights) finish when
            // the reader scrolls past them, not with time.
            .filter(
              (animation) =>
                animation.timeline === document.timeline &&
                animation.effect?.getComputedTiming().endTime !== Infinity,
            )
            // A transition replaced by a newer one rejects; that still counts as settled.
            .map((animation) => animation.finished.catch(() => undefined)),
        ),
      );
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const blocking = results.violations
        .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
        .map((violation) => ({
          id: violation.id,
          targets: violation.nodes.map((node) => node.target.join(' ')),
        }));
      expect(blocking).toEqual([]);
    });
  }

  test('has one h1 and a descriptive title', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page).toHaveTitle(/Mama & Mini/);
  });

  test('skip link is the first focusable element and moves focus to main', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
  });
});

test.describe('navigation', () => {
  test('mobile menu opens as a dialog, traps focus and closes with Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const trigger = page.getByRole('button', { name: 'Open menu' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Menu' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Mini World' })).toBeVisible();

    for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
    const focusInside = await dialog.evaluate((element) =>
      element.contains(document.activeElement),
    );
    expect(focusInside).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('desktop mega menu works with the keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const trigger = page.getByRole('button', { name: 'Mini World' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: 'Shop all Mini World' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Toddler' }).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('link', { name: 'Shop all Mini World' })).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('header controls are at least 44×44px on phones', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const controls = page.locator('header a:visible, header button:visible');
    const count = await controls.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const box = await controls.nth(i).boundingBox();
      const name =
        (await controls.nth(i).getAttribute('aria-label')) ?? (await controls.nth(i).innerText());
      expect(box, name).not.toBeNull();
      expect(box!.height, `${name} height`).toBeGreaterThanOrEqual(44);
      expect(box!.width, `${name} width`).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('pages', () => {
  test('unknown pages show the branded 404 with a search', async ({ page }) => {
    const response = await page.goto('/this-page-does-not-exist');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: "We couldn't find that page" })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search products' }).first()).toBeVisible();
  });

  test('sends security headers', async ({ request }) => {
    const response = await request.get('/');
    const headers = response.headers();
    expect(headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['x-powered-by']).toBeUndefined();
  });
});
