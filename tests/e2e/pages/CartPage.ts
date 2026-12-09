import { type Page, expect } from '@playwright/test';

/** Cart page — lines, quantity stepper, removal, empty state. */
export class CartPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto('/cart');
    await this.page.waitForLoadState('networkidle');
  }

  get emptyState() {
    return this.page.getByTestId('cart-empty');
  }

  get lines() {
    return this.page.locator('[data-testid="cart-line"]');
  }

  get checkoutButton() {
    return this.page.getByRole('link', { name: /checkout/i }).first();
  }

  get subtotal() {
    return this.page.getByText(/Subtotal/i).first();
  }

  async quantityOf(lineIndex = 0) {
    const line = this.lines.nth(lineIndex);
    return Number((await line.locator('.tabular-nums').first().innerText()).trim());
  }

  async increaseQuantity(lineIndex = 0) {
    const line = this.lines.nth(lineIndex);
    const before = Number((await line.locator('.tabular-nums').first().innerText()).trim());
    await line.getByRole('button', { name: 'Increase quantity' }).click();
    await expect(line.locator('.tabular-nums').first()).toHaveText(String(before + 1));
  }

  async decreaseQuantity(lineIndex = 0) {
    const line = this.lines.nth(lineIndex);
    const before = Number((await line.locator('.tabular-nums').first().innerText()).trim());
    await line.getByRole('button', { name: 'Decrease quantity' }).click();
    await expect(line.locator('.tabular-nums').first()).toHaveText(String(before - 1));
  }

  async removeLine(lineIndex = 0) {
    const line = this.lines.nth(lineIndex);
    await line.getByRole('button', { name: /Remove/i }).click();
    // Cart mutations are client-side state updates (no page load), so wait for
    // the DOM to reflect the removal instead of network idle.
    await expect(this.lines).not.toHaveCount(lineIndex + 1);
    await expect(line).toHaveCount(0);
  }
}