import { type Page, type Locator, expect } from '@playwright/test';

/** Catalog page — grid, filters, sort, pagination. */
export class ShopPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto('/shop');
    await expect(this.title).toBeVisible();
  }

  get title() {
    return this.page.getByTestId('shop-title');
  }

  get cards() {
    return this.page.getByTestId('product-card');
  }

  get searchInput() {
    return this.page.getByTestId('search-input').first();
  }

  get applyFilters() {
    return this.page.getByTestId('apply-filters');
  }

  get sortNewest() {
    return this.page.getByRole('link', { name: 'Newest' });
  }

  get priceHigh() {
    return this.page.getByRole('link', { name: 'Price ↓' });
  }

  get emptyState() {
    return this.page.getByText(/Nothing matches those filters/i);
  }

  card(index = 0): Locator {
    return this.cards.nth(index);
  }

  async openFirstProduct() {
    const first = this.cards.first();
    await expect(first).toBeVisible();
    const name = (await first.locator('h3').innerText()).trim();
    await first.locator('a').first().click();
    await this.page.waitForURL(/\/product\/[a-z0-9-]+/);
    return name;
  }

  async applySearch(query: string) {
    await this.searchInput.fill(query);
    await this.searchInput.press('Enter');
    // Navigating the header search is a client-side route change, so wait for
    // the URL (and the DOM it drives) rather than network idle.
    await this.page.waitForURL(query ? new RegExp(`[?&]q=${encodeURIComponent(query)}`) : /\/shop$/, { timeout: 15_000 });
    await expect(this.title).toBeVisible();
  }

  async cardCount() {
    return this.cards.count();
  }
}