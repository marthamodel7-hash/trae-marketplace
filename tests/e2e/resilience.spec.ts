import { test, expect } from '@playwright/test';
import { NotFoundPage } from './pages/NotFoundPage';

test.describe('Resilience — dead routes and recovery', () => {
  test('unknown URL renders the branded 404 with a way back', async ({ page }) => {
    const nf = new NotFoundPage(page);
    await nf.goto('/this-route-does-not-exist');
    await nf.expectBrandedRecovery();

    // the recovery action actually works
    await nf.primaryAction.click();
    await page.waitForURL(/\/$/);
    await expect(page.getByTestId('hero')).toBeVisible();
  });

  test('unknown product slug does not blow up the page', async ({ page }) => {
    const response = await page.goto('/product/a-product-that-does-not-exist-999');
    expect([200, 404]).toContain(response?.status());
    await expect(page.getByTestId('not-found-title')).toBeVisible();
  });

  test('unknown store slug does not blow up the page', async ({ page }) => {
    const response = await page.goto('/store/a-store-that-does-not-exist-999');
    expect([200, 404]).toContain(response?.status());
    await expect(page.getByTestId('not-found-title')).toBeVisible();
  });

  test('protected account route redirects to sign in instead of erroring', async ({ page }) => {
    await page.goto('/account/orders');
    await page.waitForURL(/\/auth\/login/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});