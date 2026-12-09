import { type Page, expect } from '@playwright/test';

/** Branded 404 — a dead link must offer a route back into the catalog. */
export class NotFoundPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  get title() {
    return this.page.getByTestId('not-found-title');
  }

  get primaryAction() {
    return this.page.getByRole('link', { name: /Back to the storefront/i });
  }

  get secondaryAction() {
    return this.page.getByRole('link', { name: /Shop the collection/i });
  }

  async goto(url = '/this-route-does-not-exist') {
    await this.page.goto(url);
  }

  async expectBrandedRecovery() {
    await expect(this.title).toContainText(/off the road/i);
    await expect(this.primaryAction).toBeVisible();
    await expect(this.secondaryAction).toBeVisible();
  }
}