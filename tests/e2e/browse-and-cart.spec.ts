import { test, expect } from '@playwright/test';
import { ShopPage } from './pages/ShopPage';
import { ProductPage } from './pages/ProductPage';
import { CartPage } from './pages/CartPage';

/**
 * Critical journey: catalog -> product detail -> variant pick -> add to cart.
 * This is the storefront's "add to cart" action, so it must work end to end.
 */
test.describe('Browse and add to cart', () => {
  test('user can open a product and add it to the cart', async ({ page }) => {
    const shop = new ShopPage(page);
    const pdp = new ProductPage(page);
    const cart = new CartPage(page);

    await shop.goto();
    const count = await shop.cardCount();
    test.skip(count === 0, 'catalog is empty — add products before running this journey');

    const nameFromGrid = await shop.openFirstProduct();
    await pdp.waitForLoaded();

    // product name matches what was clicked in the grid
    await expect(pdp.title).toContainText(nameFromGrid.split(' ').slice(0, 2).join(' '));

    await pdp.selectFirstAvailableVariant();
    await pdp.addToCartAndOpenCart();

    await expect(page).toHaveURL(/\/cart$/);
    await expect(cart.lines.first()).toBeVisible({ timeout: 15_000 });
    await expect(cart.lines.first()).toContainText(/\$/);
  });

  test('product page shows price, breadcrumb and image', async ({ page }) => {
    const shop = new ShopPage(page);
    await shop.goto();
    test.skip((await shop.cardCount()) === 0, 'catalog is empty');

    await shop.openFirstProduct();
    const pdp = new ProductPage(page);
    await pdp.waitForLoaded();
    await expect(pdp.breadcrumb).toBeVisible();
    await expect(pdp.gallery).toBeVisible();
    await expect(page.getByText(/\$\d/).first()).toBeVisible();
  });
});