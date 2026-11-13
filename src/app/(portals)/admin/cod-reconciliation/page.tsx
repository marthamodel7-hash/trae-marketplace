import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { COD_STATUS } from '@/lib/enums';
import { PageHeader, StatCard } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { CodBatchReconcile } from '../_components/cod-batch';
import { AdminActionForm } from '../_components/action-form';
import { collectSearchParams, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function CodReconciliationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const status = strParam(sp, 'status');

  const where: Prisma.CodCollectionWhereInput = status ? { status } : { status: { not: COD_STATUS.RECONCILED } };

  const [collections, sums, reconciliations] = await Promise.all([
    prisma.codCollection.findMany({
      where,
      include: {
        shipment: { select: { id: true, awbNo: true, trackingCode: true, provider: { select: { code: true, name: true } }, vendorOrder: { select: { vendorOrderNo: true, order: { select: { id: true, orderNo: true } }, vendor: { select: { storeName: true } } } } } },
        reconciliation: { select: { id: true, courierCode: true } },
      },
      orderBy: { shipment: { bookedAt: 'desc' } },
      take: 100,
    }),
    prisma.codCollection.groupBy({ by: ['status'], _sum: { amountDuePaisa: true, netRemittedPaisa: true }, _count: true }),
    prisma.codReconciliation.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);

  const outstanding = collections.filter((c) => c.status !== COD_STATUS.RECONCILED);
  const sumOf = (s: string) => sums.find((x) => x.status === s);
  const awaitingAmt = (sumOf(COD_STATUS.AWAITING)?._sum.amountDuePaisa ?? 0) + (sumOf(COD_STATUS.COLLECTED)?._sum.amountDuePaisa ?? 0) + (sumOf(COD_STATUS.DISPUTED)?._sum.amountDuePaisa ?? 0);
  const reconciledAmt = sumOf(COD_STATUS.RECONCILED)?._sum.netRemittedPaisa ?? 0;

  return (
    <div>
      <PageHeader title="COD Reconciliation" body="Cash-on-delivery is NOT revenue until the courier remittance is reconciled. Deferred SALE/COMMISSION postings unlock on RECONCILED." />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Awaiting reconciliation" value={formatUSD(awaitingAmt)} sub={`${(sumOf(COD_STATUS.AWAITING)?._count ?? 0) + (sumOf(COD_STATUS.COLLECTED)?._count ?? 0)} collections`} />
        <StatCard label="Remitted & reconciled" value={formatUSD(reconciledAmt)} tone="up" sub={`${sumOf(COD_STATUS.RECONCILED)?._count ?? 0} collections`} />
        <StatCard label="Disputed" value={formatUSD(sumOf(COD_STATUS.DISPUTED)?._sum.amountDuePaisa ?? 0)} tone="down" />
        <StatCard label="Open batches" value={(reconciliations.filter((r) => r.status === 'OPEN' || r.status === 'DISPUTED').length).toString()} />
      </div>

      <div className="mb-8">
        <CodBatchReconcile
          rows={outstanding
            .filter((c) => c.status === COD_STATUS.COLLECTED || c.status === COD_STATUS.REMITTED)
            .map((c) => ({
              id: c.id,
              label: c.shipment.vendorOrder.vendorOrderNo,
              subLabel: `${c.shipment.vendorOrder.order.orderNo} · ${c.shipment.vendorOrder.vendor.storeName} · ${c.shipment.provider?.code ?? 'no provider'} · ${c.status}`,
              duePaisa: c.amountDuePaisa,
              collectedPaisa: c.amountCollectedPaisa,
              deductionPaisa: c.courierDeductionPaisa,
            }))}
        />
      </div>

      <Toolbar>
        <div className="flex flex-wrap gap-2 text-xs">
          {[COD_STATUS.AWAITING, COD_STATUS.COLLECTED, COD_STATUS.REMITTED, COD_STATUS.DISPUTED, COD_STATUS.RECONCILED].map((s) => (
            <Link key={s} href={`/admin/cod-reconciliation?status=${s}`} className={`rounded-none px-3 py-1 hairline transition-colors ${status === s ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}>
              {s.toLowerCase()}
            </Link>
          ))}
          <Link href="/admin/cod-reconciliation" className={`rounded-none px-3 py-1 hairline transition-colors ${!status ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}>
            open (non-reconciled)
          </Link>
        </div>
      </Toolbar>

      <section className="mb-8">
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Collections</p>
        {collections.length === 0 ? (
          <EmptyState title="No COD collections in this state" />
        ) : (
          <Table head={['Sub-order', 'Order', 'Vendor', 'Courier', 'Due', 'Collected', 'Net remitted', 'Status', 'Action']}>
            {collections.map((c) => (
              <Tr key={c.id}>
                <Td className="text-xs text-white">{c.shipment.vendorOrder.vendorOrderNo}</Td>
                <Td><Link href={`/admin/orders/${c.shipment.vendorOrder.order.id}`} className="font-mono text-xs text-white hover:underline">{c.shipment.vendorOrder.order.orderNo}</Link></Td>
                <Td className="text-xs">{c.shipment.vendorOrder.vendor.storeName}</Td>
                <Td className="text-xs">{c.shipment.provider?.code ?? '—'}</Td>
                <Td className="tabular-nums">{formatUSD(c.amountDuePaisa)}</Td>
                <Td className="tabular-nums">{c.amountCollectedPaisa != null ? formatUSD(c.amountCollectedPaisa) : <span className="text-warning">not collected</span>}</Td>
                <Td className="tabular-nums">{c.netRemittedPaisa != null ? formatUSD(c.netRemittedPaisa) : '—'}</Td>
                <Td><StatusPill status={c.status} /></Td>
                <Td>
                  {c.status === COD_STATUS.AWAITING && (
                    <AdminActionForm action="/api/admin/cod/collect" label="Record collection" variant="secondary" payload={{ shipmentId: c.shipmentId, courierCode: c.shipment.provider?.code ?? 'SANDBOX' }} modalTitle="Record courier collection" fields={[{ kind: 'number', name: 'collectedRupees', label: 'Collected ($)', required: true }, { kind: 'number', name: 'deductionRupees', label: 'Courier fee deduction ($)', required: true, min: 0 }]} />
                  )}
                  {c.reconciliation && <span className="text-xs text-success">batch {c.reconciliation.courierCode}</span>}
                </Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>

      <section>
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Reconciliation batches (variance)</p>
        {reconciliations.length === 0 ? (
          <p className="text-sm text-white/60">No batches reconciled yet.</p>
        ) : (
          <Table head={['Period', 'Courier', 'Expected', 'Received', 'Variance', 'Status', 'Note']}>
            {reconciliations.map((r) => (
              <Tr key={r.id}>
                <Td className="tabular-nums">{r.period}</Td>
                <Td>{r.courierCode}</Td>
                <Td className="tabular-nums">{formatUSD(r.expectedPaisa)}</Td>
                <Td className="tabular-nums">{formatUSD(r.receivedPaisa)}</Td>
                <Td className={`tabular-nums ${r.variancePaisa === 0 ? 'text-success' : 'text-danger'}`}>{r.variancePaisa === 0 ? 'balanced' : `${r.variancePaisa > 0 ? '+' : '−'} ${formatUSD(Math.abs(r.variancePaisa))}`}</Td>
                <Td><StatusPill status={r.status} /></Td>
                <Td className="max-w-48 truncate text-xs">{r.note ?? '—'}</Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}
