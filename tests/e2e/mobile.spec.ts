import { test, expect } from '@playwright/test';

/** Mobile (Pixel 5) contract: hero fits, nav collapses, no horizontal overflow. */
test.describe('Mobile storefront', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('hero, CTA and brand chrome fit the small viewport', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('hero')).toBeVisible();
    await expect(page.getByTestId('hero-shop-cta')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test('desktop nav collapses into a labelled menu button', async ({ page }) => {
    await page.goto('/');
    const primaryNav = page.getByRole('navigation', { name: 'Primary' });
    await expect(primaryNav).toBeHidden();

    const toggle = page.getByRole('button', { name: /menu/i }).first();
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(page.getByRole('link', { name: 'Shop All' }).first()).toBeVisible();
  });

  test('no horizontal overflow on the catalog page', async ({ page }) => {
    await page.goto('/shop');
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});