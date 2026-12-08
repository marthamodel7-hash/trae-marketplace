# TRAЕ — Multi-Vendor Clothing & Streetwear Marketplace

**This repo is the storefront app.** The marketplace is three separately deployed Next.js apps that share one database and one set of Blob stores:

| App | Repo | Deployed at | Who |
|---|---|---|---|
| Storefront | `marthamodel7-hash/trae-marketplace` (this) | `trae-marketplace.vercel.app` | Customers (browse, cart, checkout, orders, returns) |
| Vendor | `marthamodel7-hash/trae-vendor` | `trae-vendor.vercel.app` | Vendors + public seller applications |
| Admin | `marthamodel7-hash/trae-admin` | `trae-admin.vercel.app` | Platform operators (moderation, orders, finance, COD, shipping, settings) |

The split was taken at commit `3e825f0`. All three apps point at the same Neon Postgres (`DATABASE_URL`) and the same `DATA_ENCRYPTION_KEY` and Blob stores, so a vendor application submitted in the vendor app is immediately visible in the admin app, and storefront orders appear in both. Old `/admin/*` and `/vendor/*` paths on the storefront redirect to the new apps (`next.config.ts`).

Server-side authorization on every route — the portals are genuinely separate applications, not one dashboard with swapped headings. Sessions live in the shared `Session` table, but each app's `trae_session` cookie is host-scoped, so each app has its own login page (set `SESSION_COOKIE_DOMAIN` to a shared parent domain to get one login across all three).

**Shared code** lives only in this repo — `prisma/schema.prisma`, `src/lib/**`, `src/components/ui/**`, `src/components/layout/portal-*.tsx`, `src/app/globals.css`. Change it here, then push it to the portal apps:

```bash
node scripts/sync-core.mjs ../trae-admin ../trae-vendor
npx prisma generate   # in each target; `prisma db push` runs from THIS repo only
```

## Stack

- **Next.js 16** (App Router, `src/` dir, TypeScript strict) + React 19
- **Tailwind CSS v4** — minimal glass design system (`@theme` tokens, `glass`/`hairline` utilities in `src/app/globals.css`)
- **Prisma 6 + PostgreSQL 17** (~40 models in `prisma/schema.prisma`)
- **Zod** validation (`src/lib/validation.ts`), session auth (opaque tokens, bcrypt, httpOnly cookies)
- **Vitest** — 52 domain tests against an isolated `trae_test` database

## Core engineering rules

- **Money is integer paisa** everywhere (1 PKR = 100 paisa). Commission rates are basis points (bps). Formatting happens only at the UI edge.
- **Immutable financial ledger** (`LedgerEntry`). Vendor balances are *derived* by summing ledger entries — there is no mutable balance field.
- **COD is not revenue** until the courier collection is `RECONCILED`. `recordDeliveredSubOrder` is idempotent and gates COD postings.
- **Bank-transfer proof never auto-marks paid** — an admin verification queue decides.
- **Payout completion requires a recorded bank reference**; the backend refuses without one.
- **Pending-vs-published products**: vendor edits are `ProductVersion` snapshots held for moderation; customers keep seeing the published version. Emergency *stock-decrease* bypasses moderation to prevent overselling (increases do not).
- **One master Order → N vendor sub-orders** with independent fulfillment statuses; vendors only ever see their own sub-orders (enforced server-side, not by UI hiding).
- **CNIC/IBAN encrypted at rest** (AES-256-GCM) and masked in every response; private documents served only through an auth-gated route from `storage/private/`.
- **Couriers and card gateways are adapter registries with SANDBOX implementations only.** Nothing simulates real money or real shipments and labels it as production-ready.

## Setup

Requirements: Node 20+, PostgreSQL 17 running locally.

```bash
npm install                # (add --legacy-peer-deps if npm complains)
cp .env.example .env       # then set real secrets: openssl rand -hex 32
```

If you need a fresh cluster (dev machine uses port **5455** to avoid reserved Windows ports):

```bash
initdb -D <data-dir> -A trust --no-sync
pg_ctl -D <data-dir> -o "-p 5455" start
createdb -h 127.0.0.1 -p 5455 -U postgres trae
```

Then:

```bash
npm run db:push        # create tables
npm run db:seed        # base fixtures (wipes all tables)
npm run db:seed:orders # order/payment/ledger/payout/return fixtures
npm run dev
```

### Dev accounts (seeded; password for all: `Password123!`)

- Admin — `admin@trae.pk`
- Vendors — `vendor1@concretestitch.pk`, `vendor2@…, vendor3@…` (+ one PENDING applicant)
- Customers — `sara@example.com`, `hamza@example.com`, `ayesha@example.com`

### Scripts

| Script | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js dev / production |
| `npm run db:push` / `db:seed` / `db:seed:orders` / `db:studio` | Database |
| `npm test` | Vitest domain suites (finance, COD, returns, payouts, shipping, transitions) |
| `npm run lint` | ESLint |

## Environment reference

| Var | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | `postgresql://…` (Neon on Vercel) |
| `SESSION_SECRET` | yes | opaque session token signing |
| `DATA_ENCRYPTION_KEY` | yes | 32-byte hex; rotates require re-encryption of CNIC/IBAN fields |
| `APP_URL` | yes | absolute links in notifications |
| `BLOB_PUBLIC_STORE_ID` | prod | Vercel Blob store for public images |
| `BLOB_PRIVATE_STORE_ID` | prod | Vercel Blob store for CNIC/payment/return documents |
| `BLOB_PUBLIC_READ_WRITE_TOKEN` | — | local/CI only; OIDC is used on Vercel |
| `BLOB_PRIVATE_READ_WRITE_TOKEN` | — | local/CI only; OIDC is used on Vercel |
| `NODE_ENV` | — | standard |

## Marketplace workflows at a glance

1. **Vendor onboarding** — one application bundles vendor info (CNIC, IBAN, documents) + initial products. Admin approves vendor and products *independently*; rejected products are correctable and resubmittable without restarting the application. A store goes live when the vendor is approved and ≥1 product is published.
2. **Checkout** — one cart, one payment, split into per-vendor sub-orders at order creation. Guest cart persists and merges into the account at login.
3. **Fulfillment** — vendor: PENDING → PACKED → READY_FOR_DISPATCH → book shipment (courier adapter) → label + ship → DELIVERED. Master order status rolls up as the minimum of sub-orders; a delayed vendor never blocks another's delivery.
4. **Settlement** — sub-order delivery posts SALE + COMMISSION ledger entries; COD only after reconciliation; entries become payout-eligible after the configurable return window.
5. **Payouts** — vendor requests against derived eligible balance → admin authorizes → admin completes with bank reference (posts PAYOUT debit).
6. **Returns/refunds** — customer requests within the policy window → admin decides → prorated refund + commission reversal; prepaid refunds need a bank reference to complete.

## Status

Feature-complete. Verified end-to-end on 2026-11-11:

- `npx tsc --noEmit` and `npm run build` green (~74 routes, production server boots).
- 52/52 Vitest domain tests pass against the isolated `trae_test` database.
- Browser QA of golden paths: guest browse → cart → login-gated checkout → merge → 3-vendor COD order placed (`TRD-2026-000007` → 3 sub-orders, **0 ledger rows at placement** — COD is not revenue). Vendor cross-access returns the not-found boundary with zero foreign data in the payload. A published-product price edit produced a `PENDING` `ProductVersion` while the storefront kept serving the old price; withdrawal superseded it cleanly. Admin portal smoke (dashboard/orders/payouts/review/vendors) all 200. Mobile (390×844) home and PDP render correctly.
- Known deltas and production gaps are itemised in `PRODUCTION_READINESS.md`.
