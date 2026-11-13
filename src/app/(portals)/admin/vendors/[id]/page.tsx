import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { decryptSecret, maskSecret } from '@/lib/crypto';
import { formatUSD } from '@/lib/money';
import { vendorBalanceSummary } from '@/lib/finance-engine';
import { recordAudit } from '@/lib/audit';
import { PageHeader, StatCard } from '@/components/layout/portal-shell';
import { StatusPill, Badge, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr } from '@/components/ui/table';
import { AdminActionForm } from '../../_components/action-form';
import { FULFILLMENT_STATUS } from '@/lib/enums';

export const dynamic = 'force-dynamic';

export default async function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminPage();
  const { id } = await params;
  const vendor = await prisma.vendorProfile.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true, name: true, status: true } },
      documents: { select: { id: true, type: true, fileName: true, mime: true } },
      bankAccounts: true,
      products: { select: { id: true, title: true, status: true, basePricePaisa: true, slug: true }, orderBy: { createdAt: 'desc' }, take: 50 },
      subOrders: {
        select: {
          id: true,
          vendorOrderNo: true,
          fulfillmentStatus: true,
          placedAt: true,
          updatedAt: true,
          itemsTotalPaisa: true,
          _count: { select: { shipments: true } },
        },
        orderBy: { placedAt: 'desc' },
      },
      applications: { select: { id: true, status: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 5 },
    },
  });
  if (!vendor) notFound();

  // VIEW audit for sensitive profile access
  await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'VENDOR_PROFILE_VIEWED', entityType: 'VendorProfile', entityId: vendor.id, meta: { storeName: vendor.storeName }, ip: null });

  const balance = await vendorBalanceSummary(prisma, vendor.id);
  const productCounts = await prisma.product.groupBy({ by: ['status'], where: { vendorId: vendor.id }, _count: true });
  const countOf = (s: string) => productCounts.find((c) => c.status === s)?._count ?? 0;

  // average fulfillment speed: placed → DELIVERED days
  const delivered = vendor.subOrders.filter((s) => s.fulfillmentStatus === FULFILLMENT_STATUS.DELIVERED);
  const avgDays = delivered.length > 0 ? delivered.reduce((a, s) => a + (s.updatedAt.getTime() - s.placedAt.getTime()) / 86_400_000, 0) / delivered.length : null;

  const openPayout = await prisma.payoutRequest.count({ where: { vendorId: vendor.id, status: { in: ['REQUESTED', 'APPROVED'] } } });

  return (
    <div>
      <div className="mb-4">
        <Link href="/admin/vendors" className="text-xs text-white hover:underline">← All vendors</Link>
      </div>
      <PageHeader
        title={vendor.storeName}
        body={`${vendor.legalName} · slug ${vendor.slug}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusPill status={vendor.status} />
            {vendor.status === 'SUSPENDED' ? (
              <AdminActionForm action={`/api/admin/vendors/${vendor.id}`} label="Reactivate" variant="primary" payload={{ action: 'REACTIVATE' }} confirmBody="Restore store visibility for customers?" modalTitle="Reactivate vendor" />
            ) : vendor.status !== 'PENDING' ? (
              <AdminActionForm action={`/api/admin/vendors/${vendor.id}`} label="Suspend store" danger payload={{ action: 'SUSPEND' }} confirmBody="Suspension hides the store from customers and blocks new orde$Existing orders are unaffected." modalTitle="Suspend vendor?" />
            ) : (
              <span className="text-xs text-warning">Pending — decide via Applications queue</span>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Net balance" value={formatUSD(balance.netPaisa)} />
        <StatCard label="Eligible for payout" value={formatUSD(balance.eligiblePaisa)} />
        <StatCard label="Commission paid" value={formatUSD(balance.commissionPaisa)} />
        <StatCard label="Paid out" value={formatUSD(balance.paidOutPaisa)} sub={openPayout ? `${openPayout} open payout req.` : undefined} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-card hairline bg-black/70 p-5 lg:col-span-2">
          <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Profile & banking (masked)</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-white/40">Contact</dt><dd className="text-white">{vendor.user.email}</dd></div>
            <div className="flex justify-between"><dt className="text-white/40">Phone</dt><dd className="text-white">{vendor.phone}</dd></div>
            <div className="flex justify-between"><dt className="text-white/40">Tax ID</dt><dd className="font-mono text-white">{maskedDec(vendor.cnicNumber)}</dd></div>
            <div className="flex justify-between"><dt className="text-white/40">Commission</dt><dd className="text-white">{vendor.commissionBps != null ? `${(vendor.commissionBps / 100).toFixed(2)}% (override)` : 'platform default'}</dd></div>
            <div className="flex justify-between"><dt className="text-white/40">Bank</dt><dd className="text-white">{vendor.bankName ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-white/40">Bank acct</dt><dd className="font-mono text-white">{maskedDec(vendor.iban)}</dd></div>
            <div className="flex justify-between"><dt className="text-white/40">Docs</dt><dd className="text-white">{vendor.documents.length}</dd></div>
            <div className="flex justify-between"><dt className="text-white/40">Avg fulfilment</dt><dd className="text-white">{avgDays != null ? `${avgDays.toFixed(1)} days to deliver` : 'no deliveries yet'}</dd></div>
          </dl>
          {vendor.bankAccounts.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-widestst text-white/40">Saved bank accounts</p>
              <p className="mb-3 text-xs text-white/40">Verify requested changes only after checking the vendor’s bank evidence. Previously verified accounts cannot be reactivated by retrying an approval.</p>
              <div className="space-y-3 text-sm text-white/60">
                {vendor.bankAccounts.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-none hairline p-3">
                    <div className="min-w-0 break-words">
                      <p>{b.title} · {b.bankName}</p>
                      <p className="mt-1 font-mono text-xs">{maskedDec(b.iban)}</p>
                    </div>
                    {b.isCurrent ? (
                      <Badge tone="success">Current payout account</Badge>
                    ) : (
                      <AdminActionForm
                        action={`/api/admin/vendors/${vendor.id}/bank-accounts/${b.id}/verify`}
                        label="Verify bank account"
                        payload={{ confirm: true }}
                        modalTitle="Verify payout bank account?"
                        confirmBody={`Confirm you have checked ${b.title} at ${b.bankName} (${maskedDec(b.iban)}). If this is an unverified request, it will replace the current payout destination and notify the vendor. Previously verified, superseded accounts are left unchanged.`}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-card hairline bg-black/70 p-5">
          <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Ledger summary</p>
          <div className="space-y-1.5 text-sm">
            <LedgerRow label="Gross sales" value={formatUSD(balance.grossSalesPaisa)} />
            <LedgerRow label="Commission" value={`− ${formatUSD(balance.commissionPaisa)}`} negative />
            <LedgerRow label="Refunds / returns" value={`− ${formatUSD(balance.refundsPaisa)}`} negative />
            <LedgerRow label="Adjustments" value={formatUSD(balance.adjustmentsPaisa)} />
            <LedgerRow label="Paid out" value={`− ${formatUSD(balance.paidOutPaisa)}`} negative />
            <div className="mt-2 border-t border-hairline pt-2"><LedgerRow label="Net" value={formatUSD(balance.netPaisa)} strong /></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-none bg-success/12 px-2 py-0.5 text-success">{countOf('PUBLISHED')} live</span>
            <span className="rounded-none bg-warning/12 px-2 py-0.5 text-warning">{countOf('PENDING')} pending</span>
            <span className="rounded-none bg-danger/12 px-2 py-0.5 text-danger">{countOf('REJECTED')} rejected</span>
            <span className="rounded-none bg-black px-2 py-0.5 text-white/60">{countOf('ARCHIVED')} archived</span>
          </div>
          <Link href={`/admin/finance?vendorId=${vendor.id}`} className="mt-3 block text-xs text-white hover:underline">Full ledger →</Link>
        </section>
      </div>

      <section className="mt-6">
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Products ({vendor.products.length})</p>
        {vendor.products.length === 0 ? (
          <EmptyState title="No products" />
        ) : (
          <Table head={['Title', 'Price', 'Status', 'Slug']}>
            {vendor.products.map((p) => (
              <Tr key={p.id}>
                <Td><Link href={`/admin/products?q=${encodeURIComponent(p.title)}`} className="text-white hover:underline">{p.title}</Link></Td>
                <Td className="tabular-nums">{formatUSD(p.basePricePaisa)}</Td>
                <Td><StatusPill status={p.status} /></Td>
                <Td className="text-xs text-white/40">{p.slug}</Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>

      <section className="mt-6">
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Sub-order performance ({vendor.subOrders.length})</p>
        {vendor.subOrders.length === 0 ? (
          <EmptyState title="No sub-orders yet" />
        ) : (
          <Table head={['Sub-order', 'Items total', 'Status', 'Shipment', 'Placed', 'Last update']}>
            {vendor.subOrders.slice(0, 30).map((s) => (
              <Tr key={s.id}>
                <Td><Link href={`/admin/orders?vendorOrderId=${s.id}`} className="text-white hover:underline">{s.vendorOrderNo}</Link></Td>
                <Td className="tabular-nums">{formatUSD(s.itemsTotalPaisa)}</Td>
                <Td><StatusPill status={s.fulfillmentStatus} /></Td>
                <Td>{s._count.shipments > 0 ? <Badge tone="info">booked</Badge> : <Badge tone="neutral">none</Badge>}</Td>
                <Td className="text-xs tabular-nums">{s.placedAt.toISOString().slice(0, 10)}</Td>
                <Td className="text-xs tabular-nums">{s.updatedAt.toISOString().slice(0, 10)}</Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}

function maskedDec(enc: string | null): string {
  if (!enc) return '—';
  try {
    return maskSecret(decryptSecret(enc)) ?? '••••';
  } catch {
    return '••••';
  }
}

function LedgerRow({ label, value, negative, strong }: { label: string; value: string; negative?: boolean; strong?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className="text-white/40">{label}</span>
      <span className={`tabular-nums ${strong ? 'font-medium text-white' : negative ? 'text-danger' : 'text-white/60'}`}>{value}</span>
    </div>
  );
}
