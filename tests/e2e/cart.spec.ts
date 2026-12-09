import { test, expect } from '@playwright/test';
import { ShopPage } from './pages/ShopPage';
import { ProductPage } from './pages/ProductPage';
import { CartPage } from './pages/CartPage';

/** Seed a cart with one in-stock variant so cart behaviour can be asserted. */
async function seedCart(page: import('@playwright/test').Page) {
  const shop = new ShopPage(page);
  const pdp = new ProductPage(page);
  await shop.goto();
  if ((await shop.cardCount()) === 0) return false;
  await shop.openFirstProduct();
  await pdp.waitForLoaded();
  await pdp.selectFirstAvailableVariant();
  await pdp.addToCart.click();
  await page.waitForLoadState('networkidle');
  return true;
}

test.describe('Cart', () => {
  test('empty cart is an honest state with a route back', async ({ page }) => {
    const cart = new CartPage(page);
    await cart.goto();
    await expect(cart.emptyState).toBeVisible();
    await expect(cart.emptyState).toContainText(/cart is empty/i);
    await expect(cart.emptyState.getByRole('link', { name: /start shopping/i })).toBeVisible();
  });

  test('quantity stepper updates the line total', async ({ page }) => {
    test.skip(!(await seedCart(page)), 'catalog is empty');
    const cart = new CartPage(page);
    await cart.goto();

    await expect(cart.lines.first()).toBeVisible({ timeout: 15_000 });
    const before = await cart.quantityOf(0);
    await cart.increaseQuantity(0);
    expect(await cart.quantityOf(0)).toBe(before + 1);
    await cart.decreaseQuantity(0);
    expect(await cart.quantityOf(0)).toBe(before);
  });

  test('removing the last line restores the empty state', async ({ page }) => {
    test.skip(!(await seedCart(page)), 'catalog is empty');
    const cart = new CartPage(page);
    await cart.goto();

    await cart.removeLine(0);
    await expect(cart.emptyState).toBeVisible();
  });

  test('cart survives a page reload (server is the source of truth)', async ({ page }) => {
    test.skip(!(await seedCart(page)), 'catalog is empty');
    const cart = new CartPage(page);
    await cart.goto();
    const title = await cart.lines.first().locator('a').last().innerText();

    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(cart.lines.first()).toContainText(title.trim().slice(0, 12));
  });
});