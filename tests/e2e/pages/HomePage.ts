import { type Page, expect } from '@playwright/test';

/** Storefront home page — hero, featured row, brand chrome. */
export class HomePage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto('/');
    await expect(this.hero).toBeVisible();
  }

  get hero() {
    return this.page.getByTestId('hero');
  }

  get logo() {
    return this.page.getByTestId('header-logo');
  }

  get heroCta() {
    return this.page.getByTestId('hero-shop-cta');
  }

  get featured() {
    return this.page.getByTestId('featured');
  }

  get cartLink() {
    return this.page.getByTestId('cart-link');
  }

  get heading() {
    return this.page.locator('h1');
  }

  /** Brand contract: red primary CTA + red accent in the display heading. */
  async expectBrandChrome() {
    const cta = this.heroCta.locator('button');
    await expect(cta).toHaveCSS('background-color', 'rgb(193, 18, 31)');
    await expect(this.heading).toBeVisible();
    const accent = this.heading.locator('span').first();
    await expect(accent).toHaveCSS('color', 'rgb(193, 18, 31)');
  }
}