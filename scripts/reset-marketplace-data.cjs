/**
 * Fresh-start reset for the marketplace database.
 *
 * DELETES all business data (products, vendors, applications, customers, orders,
 * payments, shipments, COD, returns, refunds, payouts, ledger, carts, wishlists,
 * notifications, audit trail, addresses) plus every session.
 *
 * KEEPS what a fresh start still needs:
 *   - ADMIN / SUPER_ADMIN users (so you can sign in to the admin portal)
 *   - PlatformSetting (platform configuration)
 *   - Category (catalog structure — products & applications need categories)
 *   - CommissionRule / CourierProvider / CourierService / ShippingRate (config)
 *
 * Safety: refuses to run against a database whose URL contains "trae_test".
 * Run scripts/backup-db.cjs first.
 *
 * Usage: DATABASE_URL="postgresql://..." node scripts/reset-marketplace-data.cjs
 */
const { PrismaClient } = require('../node_modules/@prisma/client');
const p = new PrismaClient();

// Business data. TRUNCATE ... CASCADE resolves FK ordering for us, and only
// cascades to tables that reference these — config tables are referenced BY them,
// so they survive.
const BUSINESS_TABLES = [
  'CartItem', 'Cart', 'WishlistItem', 'Wishlist',
  'Notification', 'AuditLog', 'Session',
  'OrderStatusEvent', 'TrackingEvent', 'CodCollection', 'CodReconciliation',
  'Shipment', 'VendorOrderItem', 'VendorOrder',
  'PaymentAttempt', 'PaymentWebhookEvent', 'Payment',
  'Refund', 'ReturnItem', 'ReturnEvidence', 'ReturnRequest',
  'PayoutRequest', 'LedgerEntry',
  'ProductVersion', 'ProductVariant', 'ProductImage', 'Product',
  'VendorApplicationReview', 'VendorApplication',
  'VendorDocument', 'VendorBankAccount', 'VendorProfile',
  'OrderItem', 'Order', 'Address',
];

const KEEP_CONFIG = ['PlatformSetting', 'Category', 'CommissionRule', 'CourierProvider', 'CourierService', 'ShippingRate'];

(async () => {
  const url = process.env.DATABASE_URL || '';
  if (!url) { console.error('DATABASE_URL is required.'); process.exit(1); }
  if (url.includes('trae_test')) { console.error('Refusing to reset an isolated test database.'); process.exit(1); }

  // count before
  const tables = await p.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name`,
  );
  const before = {};
  for (const t of tables) {
    before[t.table_name] = Number((await p.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM "${t.table_name}"`))[0].c);
  }
  console.log('BEFORE:', JSON.stringify(before));

  // TRUNCATE every business table that actually exists, in one CASCADE statement.
  const toTruncate = BUSINESS_TABLES.filter((t) => t in before);
  if (toTruncate.length) {
    const list = toTruncate.map((t) => `"${t}"`).join(', ');
    await p.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
    console.log(`  truncated ${toTruncate.length} tables (CASCADE): ${toTruncate.join(', ')}`);
  }

  // users: keep admins, drop everyone else (vendors/customers/applicants)
  const kept = await p.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM "User" WHERE role IN ('ADMIN','SUPER_ADMIN')`);
  const removed = await p.$executeRawUnsafe(`DELETE FROM "User" WHERE role NOT IN ('ADMIN','SUPER_ADMIN')`);
  console.log(`  cleared User: ${removed.count} removed, ${kept[0].c} admin accounts kept`);

  const after = {};
  for (const t of tables) {
    const c = await p.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM "${t.table_name}"`);
    after[t.table_name] = Number(c[0].c);
  }
  console.log('AFTER :', JSON.stringify(after));
  console.log('Reset complete. Admin accounts and platform config preserved.');
  await p.$disconnect();
})().catch((e) => {
  console.error('RESET FAILED', e.message);
  process.exit(1);
});