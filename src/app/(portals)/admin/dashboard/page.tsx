import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { PageHeader, StatCard } from '@/components/layout/portal-shell';
import { EmptyState } from '@/components/ui/primitives';
import { formatUSD } from '@/lib/money';
import { COD_STATUS, LEDGER_TYPE, ORDER_STATUS, PAYMENT_STATUS, PRODUCT_STATUS, RETURN_STATUS, VENDOR_STATUS, VERSION_STATUS } from '@/lib/enums';
import { getSetting } from '@/lib/settings';
import { SETTINGS_KEYS } from '@/lib/enums';
import Link from 'next/link';
import { OrdersTrendChart, TopVendorsRevenueChart } from '../_components/charts';

export const dynamic = 'force-dynamic';

const CONFIRMED_STATUSES = [
  ORDER_STATUS.CONFIRMED,
  ORDER_STATUS.PROCESSING,
  ORDER_STATUS.READY_FOR_DISPATCH,
  ORDER_STATUS.DISPATCHED,
  ORDER_STATUS.IN_TRANSIT,
  ORDER_STATUS.DELIVERED,
];

const NOW = Date.now();
const THIRTY_DAYS_AGO = new Date(NOW - 29 * 24 * 60 * 60 * 1000);
THIRTY_DAYS_AGO.setHours(0, 0, 0, 0);

const DAY_KEYS: string[] = (() => {
  const keys: string[] = [];
  for (let i = 29; i >= 0; i--) {
    keys.push(new Date(NOW - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  }
  return keys;
})();

export default async function AdminDashboardPage() {
  const admin = await requireAdminPage();
  const thirtyDaysAgo = THIRTY_DAYS_AGO;

  const [
    totalOrders,
    totalCustomers,
    totalVendors,
    pendingVendors,
    gmvAgg,
    commissionAgg,
    openPayouts,
    shipmentsDelivered,
    shipmentsOpen,
    openReturns,
    refundsIssued,
    codAwaitingAgg,
    codReconciledAgg,
    recentOrders,
    applicationsPending,
    productReviewsPending,
    paymentsAwaiting,
    payoutPending,
    ledgerSaleByVendor,
    defaultBps,
  ] = await Promise.all([
    prisma.order.count(),
    prisma.user.count({ where: { role: 'CUSTOMER', status: { not: 'DELETED' } } }),
    prisma.vendorProfile.count({ where: { status: VENDOR_STATUS.APPROVED } }),
    prisma.vendorProfile.count({ where: { status: VENDOR_STATUS.PENDING } }),
    prisma.order.aggregate({ where: { status: { in: CONFIRMED_STATUSES } }, _sum: { totalPaisa: true } }),
    prisma.ledgerEntry.aggregate({ where: { entryType: LEDGER_TYPE.COMMISSION }, _sum: { amountPaisa: true } }),
    prisma.payoutRequest.aggregate({ where: { status: { in: ['REQUESTED', 'APPROVED'] } }, _sum: { amountPaisa: true } }),
    prisma.shipment.count({ where: { status: 'DELIVERED' } }),
    prisma.shipment.count({ where: { status: { notIn: ['DELIVERED', 'RETURNED_TO_SENDER'] } } }),
    prisma.returnRequest.count({ where: { status: { in: [RETURN_STATUS.REQUESTED, RETURN_STATUS.UNDER_REVIEW, RETURN_STATUS.ADDITIONAL_INFO_REQUESTED] } } }),
    prisma.refund.aggregate({ where: { status: 'COMPLETED' }, _sum: { amountPaisa: true }, _count: true }),
    prisma.codCollection.aggregate({ where: { status: { in: [COD_STATUS.AWAITING, COD_STATUS.COLLECTED, COD_STATUS.REMITTED, COD_STATUS.DISPUTED] } }, _sum: { amountDuePaisa: true } }),
    prisma.codCollection.aggregate({ where: { status: COD_STATUS.RECONCILED }, _sum: { netRemittedPaisa: true, amountDuePaisa: true } }),
    prisma.order.findMany({ where: { placedAt: { gte: thirtyDaysAgo } }, select: { placedAt: true }, orderBy: { placedAt: 'asc' } }),
    prisma.vendorApplication.count({ where: { status: { in: ['PENDING', 'RESUBMITTED'] } } }),
    prisma.product.count({ where: { status: PRODUCT_STATUS.PENDING } }),
    prisma.payment.count({ where: { status: PAYMENT_STATUS.AWAITING_VERIFICATION } }),
    prisma.payoutRequest.count({ where: { status: 'REQUESTED' } }),
    prisma.ledgerEntry.groupBy({ by: ['vendorId'], where: { entryType: LEDGER_TYPE.SALE }, _sum: { amountPaisa: true }, orderBy: { _sum: { amountPaisa: 'desc' } }, take: 5 }),
    getSetting<number>(SETTINGS_KEYS.COMMISSION_DEFAULT_BPS),
  ]);

  const productVersionsPending = await prisma.productVersion.count({ where: { status: VERSION_STATUS.PENDING } });

  // 30-day orders/day buckets
  const trend: { day: string; orders: number }[] = [];
  const counts = new Map<string, number>();
  for (const o of recentOrders) {
    const k = o.placedAt.toISOString().slice(0, 10);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  for (const key of DAY_KEYS) {
    trend.push({ day: key.slice(5), orders: counts.get(key) ?? 0 });
  }

  // top-5 vendor revenue (net of commission estimate using default rate)
  const vendorIds = ledgerSaleByVendor.map((v) => v.vendorId);
  const vendorMeta = await prisma.vendorProfile.findMany({ where: { id: { in: vendorIds } }, select: { id: true, storeName: true, commissionBps: true } });
  const commAgg = await prisma.ledgerEntry.groupBy({ by: ['vendorId'], where: { vendorId: { in: vendorIds }, entryType: LEDGER_TYPE.COMMISSION }, _sum: { amountPaisa: true } });
  const commByVendor = new Map(commAgg.map((c) => [c.vendorId, Math.abs(c._sum.amountPaisa ?? 0)]));
  const topVendors = ledgerSaleByVendor.map((v) => {
    const meta = vendorMeta.find((m) => m.id === v.vendorId);
    const sale = v._sum.amountPaisa ?? 0;
    const commission = commByVendor.get(v.vendorId) ?? 0;
    return { vendor: meta?.storeName ?? 'Unknown', revenuePaisa: sale - commission };
  });

  const gmv = gmvAgg._sum.totalPaisa ?? 0;
  const commissionEarned = Math.abs(commissionAgg._sum.amountPaisa ?? 0);
  const payoutsPendingAmt = openPayouts._sum.amountPaisa ?? 0;
  const codAwaiting = codAwaitingAgg._sum.amountDuePaisa ?? 0;
  const codReconciled = codReconciledAgg._sum.netRemittedPaisa ?? 0;

  const pendingWork = [
    { label: 'Vendor applications', count: applicationsPending, href: '/admin/vendors/applications' },
    { label: 'Product reviews', count: productReviewsPending + productVersionsPending, href: '/admin/products/review' },
    { label: 'Payments awaiting verification', count: paymentsAwaiting, href: '/admin/payments' },
    { label: 'Open returns', count: openReturns, href: '/admin/returns' },
    { label: 'Payout requests', count: payoutPending, href: '/admin/payouts' },
  ];

  return (
    <div>
      <PageHeader title="Operations Dashboard" body={`Signed in as ${admin.name}. Live platform metrics — all figures aggregated from the database, nothing mocked.`} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="GMV (confirmed+)" value={formatUSD(gmv)} sub={`${totalOrders.toLocaleString()} orders total`} />
        <StatCard label="Commission earned" value={formatUSD(commissionEarned)} sub={`default ${(defaultBps / 100).toFixed(1)}%`} tone="up" />
        <StatCard label="Customers" value={totalCustomers.toLocaleString()} />
        <StatCard label="Approved vendors" value={totalVendors.toLocaleString()} sub={pendingVendors ? `${pendingVendors} pending` : undefined} />
        <StatCard label="Pending payouts" value={formatUSD(payoutsPendingAmt)} />
        <StatCard label="Shipments delivered" value={shipmentsDelivered.toLocaleString()} sub={`${shipmentsOpen} open`} />
        <StatCard label="Open returns" value={openReturns.toLocaleString()} />
        <StatCard label="Refunds issued" value={formatUSD(refundsIssued._sum.amountPaisa ?? 0)} sub={`${refundsIssued._count} refunds`} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-card hairline bg-black/70 p-5">
          <p className="mb-1 font-display text-base uppercase tracking-tight text-white text-white">Orders per day (30d)</p>
          <p className="mb-4 text-xs text-white/40">Confirmed + all-status orders placed daily</p>
          <OrdersTrendChart data={trend} />
        </div>
        <div className="rounded-card hairline bg-black/70 p-5">
          <p className="mb-1 font-display text-base uppercase tracking-tight text-white text-white">Net revenue by top 5 vendors</p>
          <p className="mb-4 text-xs text-white/40">Posted SALE minus COMMISSION from the ledger</p>
          {topVendors.length === 0 ? (
            <EmptyState title="No sales posted yet" />
          ) : (
            <TopVendorsRevenueChart data={topVendors} />
          )}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-card hairline bg-black/70 p-5">
          <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Pending work</p>
          <div className="space-y-1.5">
            {pendingWork.map((p) => (
              <Link key={p.href} href={p.href} className="flex items-center justify-between rounded-none px-3 py-2 text-sm text-white/60 transition-colors hover:bg-white/[0.04] hover:text-white">
                <span>{p.label}</span>
                <span className={`rounded-none px-2 py-0.5 text-xs font-semibold tabular-nums ${p.count > 0 ? 'bg-white/15 text-white' : 'bg-black text-white/40'}`}>{p.count}</span>
              </Link>
            ))}
          </div>
        </div>

        <div className="rounded-card hairline bg-black/70 p-5 lg:col-span-2">
          <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">COD reconciliation status</p>
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-none bg-black p-4">
              <p className="text-xs text-white/40">Outstanding (awaiting → remitted)</p>
              <p className="mt-1 font-display text-xl uppercase tracking-tight text-white text-white">{formatUSD(codAwaiting)}</p>
              <p className="mt-1 text-xs text-warning">Not counted as revenue until reconciled</p>
            </div>
            <div className="rounded-none bg-black p-4">
              <p className="text-xs text-white/40">Reconciled (net remitted)</p>
              <p className="mt-1 font-display text-xl uppercase tracking-tight text-white text-success">{formatUSD(codReconciled)}</p>
              <p className="mt-1 text-xs text-white/40">Deferred SALE/COMMISSION posted on reconcile</p>
            </div>
          </div>
          <div className="mt-4 flex gap-2 text-xs">
            <Link href="/admin/cod-reconciliation" className="text-white hover:underline">Open reconciliation desk →</Link>
            <Link href="/admin/finance" className="text-white hover:underline">Full ledger →</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
