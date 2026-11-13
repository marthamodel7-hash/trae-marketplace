import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { LEDGER_TYPE } from '@/lib/enums';
import { PageHeader, StatCard } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { collectSearchParams, intParam, pager, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

const TYPES = Object.values(LEDGER_TYPE) as string[];

export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const vendorId = strParam(sp, 'vendorId');
  const type = strParam(sp, 'type');
  const from = strParam(sp, 'from');
  const to = strParam(sp, 'to');
  const minRupees = strParam(sp, 'minRupees');
  const page = intParam(sp, 'page');

  const where: Prisma.LedgerEntryWhereInput = {
    ...(vendorId ? { vendorId } : {}),
    ...(type ? { entryType: type } : {}),
  };
  if (from || to) {
    where.createdAt = {
      ...(from && !Number.isNaN(Date.parse(from)) ? { gte: new Date(from) } : {}),
      ...(to && !Number.isNaN(Date.parse(to)) ? { lte: new Date(`${to}T23:59:59`) } : {}),
    };
  }
  if (minRupees && !Number.isNaN(Number(minRupees))) where.amountPaisa = { gte: Math.round(Number(minRupees) * 100) };

  const [total, entries, vendors] = await Promise.all([
    prisma.ledgerEntry.count({ where }),
    prisma.ledgerEntry.findMany({
      where,
      include: { vendor: { select: { storeName: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 25,
      take: 25,
    }),
    prisma.vendorProfile.findMany({ select: { id: true, storeName: true }, orderBy: { storeName: 'asc' } }),
  ]);
  const paged = pager(total, page);

  // platform P&L: revenue = |net COMMISSION| ; gross volume = SALE ; refunds = REFUND+RETURN debits
  const sums = await prisma.ledgerEntry.groupBy({ by: ['entryType'], _sum: { amountPaisa: true }, _count: true });
  const sumOf = (t: string) => Math.abs(sums.find((s) => s.entryType === t)?._sum.amountPaisa ?? 0);
  const grossSales = sumOf(LEDGER_TYPE.SALE);
  const commissionNet = Math.abs(sums.filter((s) => s.entryType === LEDGER_TYPE.COMMISSION).reduce((a, s) => a + (s._sum.amountPaisa ?? 0), 0));
  const refundsNet = sumOf(LEDGER_TYPE.REFUND) + sumOf(LEDGER_TYPE.RETURN);
  const paidOut = sumOf(LEDGER_TYPE.PAYOUT);
  const gmv = (await prisma.order.aggregate({ where: { status: { in: ['CONFIRMED', 'PROCESSING', 'READY_FOR_DISPATCH', 'DISPATCHED', 'IN_TRANSIT', 'DELIVERED'] } }, _sum: { totalPaisa: true } }))._sum.totalPaisa ?? 0;

  return (
    <div>
      <PageHeader title="Finance" body="Platform P&L (revenue = net commission; shipping margin n/a) and the full immutable ledger." />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Gross merchandise value" value={formatUSD(gmv)} sub="order totals (confirmed+)" />
        <StatCard label="Gross sales posted" value={formatUSD(grossSales)} sub={`${sums.find((s) => s.entryType === LEDGER_TYPE.SALE)?._count ?? 0} entries`} />
        <StatCard label="Platform revenue (net commission)" value={formatUSD(commissionNet)} tone="up" />
        <StatCard label="Refunds / returns" value={`− ${formatUSD(refundsNet)}`} tone="down" />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <StatCard label="Paid out to vendors" value={formatUSD(paidOut)} />
        <StatCard label="Adjustments / cancellations" value={formatUSD(sumOf(LEDGER_TYPE.ADJUSTMENT) + sumOf(LEDGER_TYPE.CANCELLATION) + sumOf(LEDGER_TYPE.SHIPPING_ADJUSTMENT))} />
        <StatCard label="COD reconciliation effects" value={formatUSD(sumOf(LEDGER_TYPE.COD_RECONCILIATION))} />
      </div>

      <Toolbar>
        <form className="flex flex-wrap items-center gap-2" method="get">
          <select name="vendorId" defaultValue={vendorId} className="rounded-none bg-black hairline px-3 py-2 text-sm text-white focus:outline-none">
            <option value="">All vendors</option>
            {vendors.map((v) => <option key={v.id} value={v.id}>{v.storeName}</option>)}
          </select>
          <select name="type" defaultValue={type} className="rounded-none bg-black hairline px-3 py-2 text-sm text-white focus:outline-none">
            <option value="">All entry types</option>
            {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input name="from" type="date" defaultValue={from} className="rounded-none bg-black hairline px-3 py-2 text-sm text-white focus:outline-none" />
          <input name="to" type="date" defaultValue={to} className="rounded-none bg-black hairline px-3 py-2 text-sm text-white focus:outline-none" />
          <input name="minRupees" defaultValue={minRupees} placeholder="Min $ (amount)" className="w-36 rounded-none bg-black hairline px-3 py-2 text-sm text-white placeholder:text-white/40 focus:outline-none" />
          <button type="submit" className="rounded-none bg-white/15 px-4 py-2 text-sm text-white hover:bg-white/25">Filter</button>
          {/* CSV export mirrors the same filters, escaping handled server-side */}
          <a
            href={`/api/admin/finance/ledger/export?${new URLSearchParams({ ...(vendorId && { vendorId }), ...(type && { type }), ...(from && { from }), ...(to && { to }), ...(minRupees && { minRupees }) }).toString()}`}
            className="rounded-none bg-white/15 px-4 py-2 text-sm text-white hover:bg-white/25"
          >
            Export CSV ↓
          </a>
        </form>
      </Toolbar>

      {entries.length === 0 ? (
        <EmptyState title="No ledger entries match" />
      ) : (
        <Table head={['When', 'Vendor', 'Type', 'Amount', 'Direction', 'Settled', 'Description', 'Refs']}>
          {entries.map((e) => (
            <Tr key={e.id}>
              <Td className="whitespace-nowrap text-xs tabular-nums">{e.createdAt.toISOString().slice(0, 16).replace('T', ' ')}</Td>
              <Td><Link href={`/admin/finance?vendorId=${e.vendorId}`} className="text-white hover:underline">{e.vendor.storeName}</Link></Td>
              <Td><StatusPill status={e.entryType} /></Td>
              <Td className={`tabular-nums ${e.amountPaisa >= 0 ? 'text-success' : 'text-danger'}`}>{formatUSD(e.amountPaisa)}</Td>
              <Td className="text-xs">{e.direction}</Td>
              <Td className="text-xs">{e.settled ? 'yes' : e.settleEligibleAt ? `from ${e.settleEligibleAt.toISOString().slice(0, 10)}` : '—'}</Td>
              <Td className="max-w-64 truncate text-xs">{e.description}</Td>
              <Td className="space-x-2 text-xs">
                {e.orderId && <Link href={`/admin/orders/${e.orderId}`} className="text-white hover:underline">order</Link>}
                {e.vendorOrderId && <Link href={`/admin/orders?vendorOrderId=${e.vendorOrderId}`} className="text-white hover:underline">sub</Link>}
              </Td>
            </Tr>
          ))}
        </Table>
      )}

      {paged.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm text-white/60">
          <span>Page {paged.page} / {paged.pages} · {total.toLocaleString()} entries (export capped at 5,000)</span>
          {paged.page > 1 && <Link href={`/admin/finance?${new URLSearchParams({ ...sp, page: String(paged.page - 1) })}`} className="text-white hover:underline">← Prev</Link>}
          {paged.page < paged.pages && <Link href={`/admin/finance?${new URLSearchParams({ ...sp, page: String(paged.page + 1) })}`} className="text-white hover:underline">Next →</Link>}
        </div>
      )}
    </div>
  );
}
