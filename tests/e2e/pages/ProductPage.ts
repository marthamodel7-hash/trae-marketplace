import { type Page, expect } from '@playwright/test';

/** Product detail page — gallery, variant picker, add to cart. */
export class ProductPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  get title() {
    return this.page.locator('h1');
  }

  get addToCart() {
    return this.page.getByTestId('add-to-cart');
  }

  get sizeChips() {
    return this.page.getByRole('button', { name: /^(S|M|L|XL|2XL)$/ });
  }

  get colorChips() {
    return this.page.getByRole('button', { name: /^(Black|Bone|Charcoal)$/i });
  }

  get breadcrumb() {
    return this.page.getByRole('navigation', { name: 'Breadcrumb' });
  }

  get gallery() {
    return this.page.locator('img').first();
  }

  async waitForLoaded() {
    // PDP streams inside Suspense, so allow for the skeleton → content swap.
    await expect(this.title).toBeVisible({ timeout: 15_000 });
    await expect(this.addToCart).toBeVisible({ timeout: 15_000 });
  }

  /** Variant must be selectable before the CTA is usable. */
  async selectFirstAvailableVariant() {
    const size = this.sizeChips.first();
    await expect(size).toBeVisible();
    await size.click();
    const color = this.colorChips.first();
    if (await color.count()) await color.click();
    await expect(this.addToCart).toBeEnabled();
  }

  async addToCartAndOpenCart() {
    await this.addToCart.click();
    await this.page.getByTestId('cart-link').click();
    await this.page.waitForURL(/\/cart$/);
  }
}