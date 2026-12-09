import { test, expect } from '@playwright/test';
import { ShopPage } from './pages/ShopPage';

test.describe('Catalog search', () => {
  let shop: ShopPage;

  test.beforeEach(async ({ page }) => {
    shop = new ShopPage(page);
    await shop.goto();
  });

  test('returns matching products for a known term', async ({ page }) => {
    const total = await shop.cardCount();
    test.skip(total === 0, 'catalog is empty');

    // search for a word that must exist in some title
    await shop.applySearch('hoodie');
    const results = await shop.cardCount();
    expect(results).toBeGreaterThan(0);
    await expect(shop.title).toContainText(/hoodie/i);
  });

  test('shows an honest empty state for nonsense input', async ({ page }) => {
    await shop.applySearch('zzqqxx-nothing-matches-this-99213');
    await expect(shop.emptyState).toBeVisible();
    expect(await shop.cardCount()).toBe(0);
    // the empty state offers a way out
    await expect(page.getByRole('link', { name: /clear all filters/i })).toBeVisible();
  });

  test('recovers when the query is cleared', async ({ page }) => {
    const initial = await shop.cardCount();
    test.skip(initial === 0, 'catalog is empty');

    await shop.applySearch('hoodie');
    const filtered = await shop.cardCount();

    await shop.searchInput.fill('');
    await shop.searchInput.press('Enter');
    await page.waitForURL(/\/shop$/);
    await expect(shop.title).toBeVisible({ timeout: 15_000 });

    expect(await shop.cardCount()).toBe(initial);
    expect(filtered).toBeLessThanOrEqual(initial);
  });
});