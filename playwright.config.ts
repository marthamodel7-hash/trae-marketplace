import { defineConfig, devices } from '@playwright/test';

/**
 * E2E config — storefront (trae-marketplace).
 *
 * The app under test runs a real production build (`next start`) for stability,
 * with DATABASE_URL forced to the LOCAL database:
 * `next start` sets NODE_ENV=production, so Next would otherwise load
 * `.env.production.local`, whose DATABASE_URL points at the *production* Neon
 * database. A local production-mode server must never read production data.
 *
 * Artifacts: HTML report + JUnit XML for CI, plus trace/screenshot/video on failure.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: 2,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['junit', { outputFile: 'playwright-results.xml' }],
    ['json', { outputFile: 'playwright-results.json' }],
  ],
  outputDir: 'test-results',
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3100',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 5'] } },
  ],
  webServer: {
    command:
      'set DATABASE_URL=postgresql://postgres@127.0.0.1:5432/trae && npm run start -- -p 3100',
    url: 'http://localhost:3100',
    // Playwright owns the server: reuse a stale/dead one left behind by an
    // interrupted run and every test fails on a half-rendered page.
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});