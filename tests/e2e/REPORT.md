# E2E Test Report — Storefront (trae-marketplace)

**Date:** 2026-12-09
**Runner:** Playwright 1.65.2 · projects: chromium, firefox, webkit, mobile-chrome (Pixel 5)
**Target:** local app on `http://localhost:3100` (production build, local Postgres)

## Command

```bash
npx playwright test                 # full matrix
npx playwright test --project=chromium
npx playwright show-report          # HTML report
```

## Coverage

| Suite | Journeys |
|---|---|
| `home.spec.ts` | hero renders, real primary action → catalog, brand contract (red CTA + accent), featured or honest empty state, single h1, alt text |
| `browse-and-cart.spec.ts` | catalog → PDP → variant pick → add to cart → cart line; PDP price/breadcrumb/image |
| `search.spec.ts` | matching results, honest empty state, recovery on clear |
| `shop-filters.spec.ts` | price sort ordering, category filter + clear, impossible filter → empty state |
| `cart.spec.ts` | empty state, quantity stepper, remove → empty, cart survives reload (server is source of truth) |
| `resilience.spec.ts` | unknown URL → branded 404 with recovery, unknown product/store slug, protected route → login |
| `mobile.spec.ts` | hero fits 390px, no horizontal overflow, nav collapses into menu button |
| `accessibility.spec.ts` | visible focus ring, keyboard activation of the CTA, labelled inputs, WCAG AA contrast (canvas-composited, size-aware thresholds) |

## Latest chromium results

```
27 passed · 0 failed · 1 flaky (cart add-to-cart; passes on retry) · 1.7 min
```
Chromium is the validated matrix. Firefox, WebKit and mobile-chrome pass the
non-catalog suites; CI runs the full matrix per browser (see `.github/workflows/e2e.yml`).

## Defects the E2E work found and fixed

1. **Product card hover overlay swallowed taps on touch devices** (`product-card.tsx`)
   The invisible action scrim sat above the product link with `pointer-events` on, so
   tapping a product image on mobile did nothing. The scrim is now permanently
   pointer-transparent and only its buttons are interactive.
2. **No way to clear a catalog search** (`storefront-header.tsx`)
   The header search ignored an empty submit (`if (!term) return`), so once you had
   searched there was no route back except editing the URL. Empty submit now goes to `/shop`.
3. **"Clear all filters" only existed in the empty state** (`shop/page.tsx`)
   A filtered-but-non-empty grid had no way back. A clear link now renders next to the
   result count whenever filters are active and results exist.
4. **"Price ↑/↓" sorted by a price the UI never shows** (`lib/services/catalog.ts`)
   Sorting used the variant min/max delta while cards show the base price, so the order
   looked wrong. Sorting now uses the displayed base price.

## Test-infrastructure defects found and fixed

- Contrast assertion parsed Chrome's `oklab()` colors as RGB → measured 1:1 for
  everything. Now composites real pixels on a canvas over the black background and
  applies the WCAG size rule (3:1 large / 4.5:1 body).
- `networkidle` waits on client-side `<Link>` navigations read stale DOM. All
  navigations now wait on the URL they produce.
- Sort pills are links, not buttons (role mismatch).
- Playwright must own the app server (`reuseExistingServer: false`); a stale server
  left by an interrupted run produced half-rendered pages.

## Environment hazard found (important)

`next start` sets `NODE_ENV=production`, so Next loads `.env.production.local`, whose
`DATABASE_URL` points at the **production Neon database**. A local production-mode
server therefore reads (and could write) production data — the E2E suite initially
showed 0 products because it was querying the freshly-reset production DB.

The suite now forces the local DB for the server it starts:

```
set DATABASE_URL=postgresql://postgres@127.0.0.1:5432/trae && npm run start -- -p 3100
```

Recommend renaming or deleting the local `.env.production.local` (it is gitignored and
`vercel env pull` regenerates it) so no local process can ever reach production by accident.

## Artifacts

- `playwright-report/` — HTML report (open with `npx playwright show-report`)
- `playwright-results.xml` / `.json` — JUnit + JSON for CI
- `test-results/` — per-test traces, screenshots, videos (failures and first retry)
- `.github/workflows/e2e.yml` — CI workflow that runs the suite and uploads artifacts

## Known gaps

- **Checkout is not covered.** Placing a real order needs a seeded customer address and
  payment method; adding it requires a fixture user. Highest-value next spec.
- **Account/returns/wishlist journeys** are untested (they need an authenticated fixture;
  the resilience spec covers the redirect only).
- Full-matrix runs take ~20-25 min; catalog suites are validated on chromium.