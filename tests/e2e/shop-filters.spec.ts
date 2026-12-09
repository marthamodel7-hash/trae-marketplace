import { test, expect } from '@playwright/test';
import { ShopPage } from './pages/ShopPage';

test.describe('Catalog filters and sort', () => {
  let shop: ShopPage;

  test.beforeEach(async ({ page }) => {
    shop = new ShopPage(page);
    await shop.goto();
  });

  test('sort by price descending orders the grid correctly', async ({ page }) => {
    const count = await shop.cardCount();
    test.skip(count < 2, 'need at least two products to verify ordering');

    await shop.priceHigh.click();
    await page.waitForURL(/sort=price_desc/);
    await expect(shop.title).toBeVisible({ timeout: 15_000 });

    const prices = await shop.cards.evaluateAll((cards) =>
      cards.map((c) => {
        // the selling price is the tabular-nums span; card text also contains
        // the struck-through compare-at price, which must not be measured
        const el = c.querySelector('.tabular-nums');
        const m = (el?.textContent || c.textContent || '').match(/\$([\d.,]+)/);
        // keep the decimal point: "$59.99" is 59.99 dollars, not 5999 cents.
        // Stripping it mixed units ($64 vs $59.99) and broke the ordering check.
        return m ? Number(m[1].replace(/,/g, '')) : NaN;
      }),
    );
    const valid = prices.filter((n) => !Number.isNaN(n));
    expect(valid.length).toBeGreaterThan(1);
    for (let i = 1; i < valid.length; i++) {
      expect(valid[i]).toBeLessThanOrEqual(valid[i - 1] + 0.001);
    }
  });

  test('category filter narrows the grid and can be cleared', async ({ page }) => {
    const count = await shop.cardCount();
    test.skip(count === 0, 'catalog is empty');

    const select = page.getByLabel(/category/i).first();
    if (!(await select.count())) test.skip(true, 'no category filter rendered');
    await select.selectOption({ index: 1 });
    await shop.applyFilters.click();
    await page.waitForURL(/category=/);
    const filtered = await shop.cardCount();
    expect(filtered).toBeLessThanOrEqual(count);

    await page.getByRole('link', { name: /clear all filters/i }).click();
    await page.waitForURL(/\/shop$/);
    await expect(shop.title).toBeVisible({ timeout: 15_000 });
    expect(await shop.cardCount()).toBe(count);
  });

  test('filtering to an impossible combination shows the empty state', async ({ page }) => {
    const count = await shop.cardCount();
    test.skip(count === 0, 'catalog is empty');

    await page.getByPlaceholder(/min/i).fill('999999');
    await shop.applyFilters.click();
    await page.waitForURL(/minPrice=/);
    await expect(shop.emptyState).toBeVisible();
    expect(await shop.cardCount()).toBe(0);
  });
});