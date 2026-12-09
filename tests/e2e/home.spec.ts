import { test, expect } from '@playwright/test';
import { HomePage } from './pages/HomePage';

test.describe('Storefront home', () => {
  let home: HomePage;

  test.beforeEach(async ({ page }) => {
    home = new HomePage(page);
    await home.goto();
  });

  test('renders the hero, brand logo and a real primary action', async ({ page }) => {
    await expect(home.logo).toBeVisible();
    await expect(home.heading).toContainText(/Fueling/i);
    await expect(home.heroCta).toBeVisible();
    // the action must actually lead into the catalog
    await home.heroCta.locator('button').click();
    await page.waitForURL(/\/shop$/);
    await expect(page.getByTestId('shop-title')).toBeVisible({ timeout: 15_000 });
  });

  test('carries the black & red brand contract', async () => {
    await home.expectBrandChrome();
  });

  test('shows featured gear or an honest empty state', async ({ page }) => {
    const cards = home.featured.getByTestId('product-card');
    const cardCount = await cards.count();
    if (cardCount === 0) {
      await expect(page.getByText(/awaiting new gear drops/i)).toBeVisible();
    } else {
      expect(cardCount).toBeGreaterThan(0);
      await expect(cards.first().locator('h3')).not.toBeEmpty();
    }
  });

  test('exposes exactly one h1 and labelled navigation', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop nav collapses into the menu button on mobile — see mobile.spec.ts');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
  });

  test('every image declares alt text (decorative images use alt="")', async ({ page }) => {
    const missing = await page.evaluate(() => Array.from(document.images).filter((img) => !img.hasAttribute('alt')).length);
    expect(missing).toBe(0);
  });
});