# AGENT CONTRACT — TRAЕ Marketplace

Stack: Next.js 16 (App Router, src dir, TS strict), Tailwind v4 (`@theme` tokens in globals.css), Prisma 6 + PostgreSQL (`prisma/schema.prisma`, `DATABASE_URL` in `.env`), zod v3-style schemas in `src/lib/validation.ts`.

Money = integer PAISA (Rs × 100). Never floats. Use `src/lib/money.ts` (`formatPKR`, `applyBps`, `rupeesToPaisa`).
Status strings centralized in `src/lib/enums.ts`. Display with `<StatusPill status=…>`.

## Auth & guards (`src/lib/`)
- `auth.ts`: `getCurrentUser()`, `createSession(user, ip?, ua?)`, `destroySession()`, `hashPassword`, `verifyPassword`
- `rbac.ts`: `requireUser()`, `requireRole(...)`, `requireAdmin()`, `requireAdminPage()`, `requireVendorPage()`, `requireVendor(userId, vendorId?)`, `getVendorProfile(userId)`
- `api.ts`: route handlers MUST use `api(handler)` wrapper + `parseBody(req, zodSchema)` + `ok(data)` + `rateLimit(key)` + `reqIp(req)`. Errors via `throw new ApiError(status, message, code, details)`.
- `crypto.ts`: `encryptSecret/decryptSecret/maskSecret` — CNIC & IBAN are encrypted at rest, masked in every response.
- `settings.ts`: `getSetting/setSetting/allSettings` (keys in enums `SETTINGS_KEYS`).
- `audit.ts`: `recordAudit({actorId, actorRole, action, entityType, entityId, meta, ip})` — call for every admin/vendor state change.
- `notify.ts`: `notify(tx|prisma, userId, {type,title,body,link})` — in-app only. Never claim email/SMS delivery.
- `finance-engine.ts`: `resolveCommissionBps`, `postLedger` (immutable), `recordDeliveredSubOrder(tx, vendorOrderId)` (idempotent; COD gated on RECONCILED), `recordRefund`, `vendorBalanceSummary(db, vendorId)`.
- `ids.ts`: `slugify/uniqueSlug/formatOrderNo/formatVendorOrderNo/formatReturnNo/shortId`.
- `courier.ts` / `payments.ts`: adapter registries, SANDBOX only — sandbox artifacts must stay labeled.

## UI contracts (`src/components/ui/`, layout)
- primitives: `Button(variant,size,loading)`, `Input`, `Textarea`, `Select`, `Field(label,error,hint)`, `Badge(tone)`, `StatusPill`, `Skeleton`, `Spinner`, `EmptyState`, `Price`
- overlay: `Modal`, `ConfirmDialog`, `toast(kind,msg)` (client)
- table: `Table/Tr/Td/Th/Toolbar`
- portal-shell: `PortalShell({sections,brand,accent,user,actions,children})`, `PageHeader`, `StatCard`
- storefront: `ProductCard({product: ProductCardData})` (src/components/storefront/product-card.tsx)
- cart store: `src/stores/cart.ts` (`useCart` zustand+persist; server Cart is source of truth)

Design: deep charcoal (ink-950/900/800), ivory text (paper), brass accent (signal). Glass ONLY for sticky nav, modals, floating controls (`glass`, `glass-strong` utilities). Hairline borders. No gradient soup, no glow, minimal animation (`animate-fade-up`). 4:5 product imagery. Portal pages: server components fetching via prisma directly (guarded), mutations via `/api/*` route handlers + client fetch, or server actions where simpler.

## Data model highlights
- One `Order` → N `VendorOrder` (sub-orders, own `fulfillmentStatus`) → `Shipment` (1/sub-order) + optional `CodCollection`.
- Product moderation: `Product.status` (DRAFT|PENDING|PUBLISHED|REJECTED|ARCHIVED) + `ProductVersion.data` JSON snapshots for edits pending approval. Never overwrite published fields while a version is PENDING.
- Vendor store public only when `VendorProfile.status=APPROVED` AND ≥1 PUBLISHED product.
- Guest cart: `Cart.guestToken` cookie `trae_guest` (64 hex) → merge into user's Cart on login (server-side).
- Ledger: every financial event = immutable `LedgerEntry` rows; balances are derived (`vendorBalanceSummary`), never a mutable field.

## Repo layout (since the 3-app split)

Admin and vendor portals are no longer in this repo. This repo is the **storefront app**.

| Repo | Owns |
|---|---|
| `trae-marketplace` (this) | `src/app/(store)/**`, `src/app/(auth)/**`, `src/components/layout/**` (storefront parts), `src/app/api/auth|cart|checkout|catalog|account|returns|upload|webhooks/**`, shared core (`prisma/schema.prisma`, `src/lib/**`, `src/components/ui/**`, `src/components/layout/portal-*.tsx`) |
| `trae-admin` | admin portal + `api/admin/**` (copy of shared core lives there) |
| `trae-vendor` | vendor portal + `api/vendor/**` + public application wizard (copy of shared core lives there) |

Shared core is **edited here only** and pushed out with `node scripts/sync-core.mjs ../trae-admin ../trae-vendor`. Schema changes: edit here → sync → `prisma db push` from this repo only.

Agent ownership within a repo (do not edit files outside your set):
- Agent A (storefront): `src/app/(store)/**`, `src/app/(auth)/**`, `src/app/api/auth/**`, `api/cart/**`, `api/checkout/**`, `api/catalog/**`, `api/upload/**`, `src/lib/services/checkout.ts`
- Agent B (vendor portal, in `trae-vendor`): vendor pages + `api/vendor/**` + `src/lib/services/vendor.ts`
- Agent C (admin portal, in `trae-admin`): admin pages + `api/admin/**` + `src/lib/services/admin.ts`
- Agent D (domain services + tests, in this repo): `src/lib/services/fulfillment.ts`, `returns.ts`, `payout.ts`, `cod.ts`, `shipping.ts`, `src/app/api/webhooks/**`, `src/lib/__tests__/**`

## Service signatures D exposes to B/C (implement exactly, in src/lib/services/)
```
shipping.quote({city, itemsTotalPaisa, weightGrams}): Promise<{serviceCode, ratePaisa, etaDays, providerCode, sandbox:boolean}>
fulfillment.markVendorOrderStatus(vendorUserId, vendorOrderId, next: FULFILLMENT_STATUS): Promise<void> // validated transitions; on DELIVERED → recordDeliveredSubOrder + notify
fulfillment.bookShipment(vendorUserId, vendorOrderId, providerCode, serviceCode, weightGrams): Promise<Shipment> // sandbox-labeled AWB
returns.createReturnRequest(userId, input: returnRequestSchema): Promise<ReturnRequest>
returns.adminDecideReturn(adminUserId, requestId, decision: 'APPROVE'|'REJECT'|'REQUEST_INFO', note?): Promise<void> // APPROVE creates Refund REQUESTED + recordRefund ledger
returns.completeRefund(adminUserId, refundId, bankReference): Promise<void> // sets REFUNDED status paths, marks refund COMPLETED
payout.requestPayout(vendorUserId, amountPaisa): Promise<PayoutRequest> // amount ≤ eligible balance
payout.authorizePayout(adminUserId, payoutId): Promise<void>
payout.completePayout(adminUserId, payoutId, bankReference): Promise<void> // posts PAYOUT debit; REFUSES without bankReference
cod.recordCollection(courierCode, shipmentId, collectedPaisa, deductionPaisa): Promise<CodCollection>
cod.reconcile(adminUserId, collectionIds: string[], expectedPaisa, receivedPaisa, note?): Promise<CodReconciliation> // marks RECONCILED then attempts deferred ledger posting for COD sub-orders
```
Cross-portal rule: every vendor-scoped query filters by session vendor id server-side. Admin mutations write audit logs. Never return raw CNIC/IBAN to client components.
