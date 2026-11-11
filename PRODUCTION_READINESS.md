# Production Readiness Report — TRAЕ Marketplace

Date: 2026-11-11 · Built against the master spec §22/§26 acceptance rules.

## 1. Verified this session (evidence-backed)

| Spec rule | How verified | Result |
|---|---|---|
| One master order → N vendor sub-orders, independent fulfillment | Placed 3-vendor COD order via UI (`TRD-2026-000007`); queried DB | 3 `VendorOrder` rows, each `PENDING`, master `CONFIRMED/UNPAID` |
| COD is NOT revenue until courier reconciliation | Ledger count for new order immediately after placement; `cod.test.ts` + `fulfillment.test.ts` | 0 ledger rows at placement; reconcile posts deferred SALE+COMMISSION exactly once |
| Vendor data isolation server-side | Logged in as vendor1, fetched vendor3's sub-order page by id | Not-found boundary rendered; grep of full HTML/RSC payload: 0 foreign identifiers. Own sub-order renders normally |
| Pending-vs-published product edits | POST full product edit with new price as vendor1 | API returned `{kind:"VERSION"}` 201; published row unchanged (Rs 2,450 still served on PDP); version `PENDING`; `DELETE …/version` → `SUPERSEDED`, no leak |
| Payout completion requires bank reference | `payout.test.ts` "REQUESTED → APPROVED → COMPLETED … requires a bank reference" + live eligible-balance probe | Backend refuses without ref; vendor with undelivered COD orders shows eligible Rs 0 and request is rejected with `EXCEEDS_ELIGIBLE` |
| Bank-transfer proof never auto-marks paid | `returns`/payment tests + code path (admin verification queue) | Covered by suite; proof only creates a `PENDING_VERIFICATION` record |
| Immutable ledger, derived balances | No mutable balance column anywhere; all reads sum `LedgerEntry` | Enforced by schema + finance-engine tests (52/52 pass) |
| Build/typecheck | `npx tsc --noEmit`, `npm run build`, `npm run start` | Green; ~74 routes; production server boots |
| Mobile | 390×844 screenshots of home + PDP | Layout clean, no horizontal overflow |

## 2. Known deltas (shipped but not perfect)

- **Audit IP gaps**: some delegated admin actions drop the `ip` argument when handing off to shared services (`src/lib/services/admin.ts`); audit rows still exist, just without IP.
- **Cross-vendor HTTP status**: foreign sub-order page returns HTTP 200 with not-found *content* (Next.js streamed shell) rather than a literal 404 status. No data leaks; status code is imprecise.
- **Header cart badge** can lag after direct-API cart mutations (zustand store isn't re-fetched); refresh fixes it. Cosmetic.
- **PDP wishlist button** doesn't pre-show "saved" state for signed-in users on first paint (toggle works; POST returns current state).
- **Cart page vendor name** links to `/shop` instead of the vendor store page.
- **COD "Record collection"** 422s before delivery — correct per rules, but the error copy could say "shipment not delivered yet" more explicitly.
- **Action-name drift** (e.g. `PAYOUT_APPROVED`) vs the original contract vocabulary; consistent within code, differs from early drafts.

## 3. Gating items before real production

1. **Migrations**: schema is applied via `prisma db push`. Generate a migration history (`prisma migrate dev` → `migrate deploy` in CI) before any non-dev database.
2. **Sandbox-only integrations**: courier and card-gateway registries ship SANDBOX adapters only, honestly labeled. Real FeasNet/Leopards/Easypaisa/Knet integrations require credential onboarding and adapter implementations — deliberately not faked.
3. **Rate limiting is in-process** (`src/lib/api.ts` memory map). Multi-instance deployments need Redis or edge-level limiting.
4. **Notifications are in-app only** — no email/SMS provider wired (order confirmations, payout notices). Add a provider + queue.
5. **Secrets & rotation**: `DATA_ENCRYPTION_KEY` rotation requires a re-encryption job for CNIC/IBAN columns; no runbook exists yet.
6. **No middleware layer**: portal gating is per-page/per-route (verified working), but a defense-in-depth `middleware.ts` role check per portal prefix is recommended.
7. **No CI/CD or automated E2E**: typecheck/build/vitest are local. Add a pipeline; add Playwright journeys for checkout, fulfillment, COD reconcile.
8. **Observability**: no structured logging, metrics, or error tracking. Money paths should emit correlation ids.
9. **Backups/DR**: undefined. Postgres PITR or at least scheduled `pg_dump` + tested restore.
10. **Load**: dev fixtures only; no perf testing on list pages with realistic volumes; add indexes review (`Order.orderNo`, `VendorOrder.vendorId`, ledger `vendorId+createdAt`).

## 4. Honest summary

The marketplace is functionally complete and its hardest invariants (COD deferral, ledger immutability, vendor isolation, moderation of edits, bank-reference-gated payouts) are enforced server-side and verified by both tests and live browser/DB QA. It is **not** deployable to real customers yet: payments/couriers are sandbox adapters, there are no migrations/CI/observability/backups, and notification delivery is in-app only. The gating list above is the shortest path to production.
