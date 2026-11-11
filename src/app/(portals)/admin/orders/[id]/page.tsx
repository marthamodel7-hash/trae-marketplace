import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatPKR } from '@/lib/money';
import { FULFILLMENT_STATUS } from '@/lib/enums';
import { recordAudit } from '@/lib/audit';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, Badge, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr } from '@/components/ui/table';
import { AdminActionForm } from '../../_components/action-form';
import { reqIpFromHeaders } from '../../_lib/nav-helper';

export const dynamic = 'force-dynamic';

const FORCEABLE = Object.values(FULFILLMENT_STATUS) as string[];

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminPage();
  const { id } = await params;
  const ip = await reqIpFromHeaders();

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true, name: true, phone: true } },
      items: { include: { product: { select: { slug: true } } } },
      subOrders: {
        include: {
          vendor: { select: { id: true, storeName: true, slug: true } },
          items: true,
          shipments: { include: { provider: true, events: { orderBy: { occurredAt: 'desc' } }, codCollection: true } },
        },
      },
      payments: { include: { attempts: true } },
      refunds: true,
      returnRequests: { include: { items: true } },
      statusEvents: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!order) notFound();

  await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'ORDER_VIEWED', entityType: 'Order', entityId: order.id, meta: { orderNo: order.orderNo }, ip });

  const address = (() => {
    try {
      return JSON.parse(order.addressSnapshot) as Record<string, string>;
    } catch {
      return {};
    }
  })();

  const hasDispatched = order.subOrders.some((s) => ([FULFILLMENT_STATUS.DISPATCHED, FULFILLMENT_STATUS.IN_TRANSIT, FULFILLMENT_STATUS.DELIVERED] as string[]).includes(s.fulfillmentStatus));
  const cancellable = order.status !== 'CANCELLED' && !hasDispatched;

  return (
    <div>
      <div className="mb-4">
        <Link href="/admin/orders" className="text-xs text-info hover:underline">← All orders</Link>
      </div>
      <PageHeader
        title={order.orderNo}
        body={`Placed ${order.placedAt.toISOString().slice(0, 16).replace('T', ' ')} · ${order.paymentMethod.replace('_', ' ')}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusPill status={order.status} />
            <StatusPill status={order.paymentStatus} />
          </div>
        }
      />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-card hairline bg-ink-900/70 p-4 text-sm">
            <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-faint">Customer</p>
            <Link href={`/admin/customers/${order.user.id}`} className="text-paper hover:underline">{order.user.name}</Link>
            <p className="text-xs text-muted">{order.user.email}</p>
            <p className="text-xs text-muted">{order.user.phone ?? '—'}</p>
          </div>
          <div className="rounded-card hairline bg-ink-900/70 p-4 text-sm">
            <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-faint">Shipping address</p>
            <p className="text-paper">{address.recipient ?? '—'}</p>
            <p className="text-xs text-muted">{address.line1} {address.line2 ?? ''}</p>
            <p className="text-xs text-muted">{address.city}, {address.province} {address.postalCode ?? ''}</p>
            <p className="text-xs text-muted">{address.phone}</p>
          </div>
        </div>

        <div className="rounded-card hairline bg-ink-900/70 p-4 text-sm">
          <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-faint">Totals</p>
          <div className="space-y-1 text-muted">
            <div className="flex justify-between gap-8"><span>Subtotal</span><span className="tabular-nums text-paper">{formatPKR(order.subtotalPaisa)}</span></div>
            <div className="flex justify-between gap-8"><span>Shipping</span><span className="tabular-nums text-paper">{formatPKR(order.shippingPaisa)}</span></div>
            {order.discountPaisa > 0 && <div className="flex justify-between gap-8"><span>Discount</span><span className="tabular-nums text-signal">− {formatPKR(order.discountPaisa)}</span></div>}
            <div className="mt-1 flex justify-between gap-8 border-t border-hairline pt-1"><span className="text-paper">Total</span><span className="tabular-nums text-paper">{formatPKR(order.totalPaisa)}</span></div>
          </div>
          <div className="mt-3">
            {cancellable ? (
              <AdminActionForm action={`/api/admin/orders/${order.id}`} label="Cancel whole order" danger payload={{ action: 'CANCEL' }} modalTitle="Cancel this order?" fields={[{ kind: 'textarea', name: 'reason', label: 'Reason', required: true }]} confirmBody="Restocks all variants and notifies customer + vendors. Cancellation ledger posts only for sub-orders whose SALE already posted." />
            ) : order.status === 'CANCELLED' ? (
              <p className="text-xs text-danger">Order is cancelled.</p>
            ) : (
              <p className="max-w-48 text-xs text-warning">Cannot cancel: a sub-order is already dispatched/in transit/delivered. Use returns & refunds instead.</p>
            )}
          </div>
        </div>
      </div>

      {order.subOrders.map((s) => {
        const shipment = s.shipments[0];
        return (
          <section key={s.id} className="mb-6 rounded-card hairline bg-ink-900/70 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-paper">
                  <Link href={`/admin/vendors/${s.vendor.id}`} className="hover:underline">{s.vendor.storeName}</Link>{' '}
                  <span className="font-mono text-xs text-faint">{s.vendorOrderNo}</span>
                </p>
                <p className="text-xs text-muted">items {formatPKR(s.itemsTotalPaisa)} · shipping {formatPKR(s.shippingPaisa)}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusPill status={s.fulfillmentStatus} />
                <AdminActionForm action={`/api/admin/suborders/${s.id}`} label="Force status" variant="secondary" modalTitle={`Force ${s.vendorOrderNo} status`} fields={[{ kind: 'select', name: 'status', label: 'New fulfillment status', required: true, options: FORCEABLE.filter((f) => f !== s.fulfillmentStatus).map((f) => ({ value: f, label: f.replace(/_/g, ' ') })) }, { kind: 'textarea', name: 'note', label: 'Internal note (optional)' }]} hint="Admin override — validates target status and posts revenue if forcing to DELIVERED." />
              </div>
            </div>

            <Table head={['Product', 'Variant', 'Qty', 'Unit', 'Line', 'Commission']}>
              {s.items.map((vi) => {
                // VendorOrderItem only carries the scalar orderItemId — join against the
                // order's own items (already loaded with product).
                const it = order.items.find((oi) => oi.id === vi.orderItemId);
                if (!it) return null;
                return (
                  <Tr key={vi.id}>
                    <Td><Link href={`/products/${it.product.slug}`} className="text-paper hover:underline">{it.titleSnapshot}</Link></Td>
                    <Td>{it.variantLabel}</Td>
                    <Td className="tabular-nums">{vi.quantity}{it.refundedQuantity > 0 && <Badge tone="danger" className="ml-2">{it.refundedQuantity} refunded</Badge>}</Td>
                    <Td className="tabular-nums">{formatPKR(it.unitPricePaisa)}</Td>
                    <Td className="tabular-nums">{formatPKR(it.lineTotalPaisa)}</Td>
                    <Td className="tabular-nums text-xs">{(it.commissionBps / 100).toFixed(2)}%</Td>
                  </Tr>
                );
              })}
            </Table>

            {shipment ? (
              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-lg bg-ink-800/50 p-4">
                  <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-faint">Shipment</p>
                  <p className="text-sm text-paper">{shipment.provider?.name ?? 'No provider'} · <span className="font-mono text-xs">{shipment.awbNo ?? 'no AWB'}</span></p>
                  <p className="text-xs text-muted">Status <StatusPill status={shipment.status} /> {shipment.weightGrams ? `· ${shipment.weightGrams}g` : ''}</p>
                  {shipment.trackingCode && <p className="mt-1 font-mono text-[11px] text-faint">{shipment.trackingCode}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <AdminActionForm action="/api/admin/shipping/tracking" label="Add tracking event" variant="secondary" payload={{ action: 'ADD_EVENT', shipmentId: shipment.id }} modalTitle="Manual tracking event" fields={[{ kind: 'select', name: 'status', label: 'Status', required: true, options: ['LABEL_CREATED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED_DELIVERY', 'RETURNED_TO_SENDER', 'EXCEPTION'].map((s2) => ({ value: s2, label: s2.replace(/_/g, ' ') })) }, { kind: 'text', name: 'location', label: 'Location (optional)' }, { kind: 'text', name: 'note', label: 'Note (optional)' }]} />
                    {shipment.provider?.code === 'SANDBOX' && (
                      <AdminActionForm action="/api/admin/shipping/tracking" label="Sync (SANDBOX)" variant="ghost" payload={{ action: 'SYNC_SANDBOX', shipmentId: shipment.id }} confirmBody="Only the SANDBOX adapter is registered — this fabricates a labeled sandbox event, not real courier data." modalTitle="Sandbox tracking sync" />
                    )}
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {shipment.events.map((e) => (
                      <div key={e.id} className="text-xs">
                        <span className={e.source === 'SANDBOX' ? 'text-warning' : 'text-muted'}>{e.occurredAt.toISOString().slice(0, 16).replace('T', ' ')} · {e.status}{e.location ? ` · ${e.location}` : ''} <span className="text-faint">[{e.source}]</span></span>
                        {e.note && <p className="text-faint">{e.note}</p>}
                      </div>
                    ))}
                    {shipment.events.length === 0 && <p className="text-xs text-faint">No tracking events yet.</p>}
                  </div>
                </div>
                {shipment.codCollection && (
                  <div className="rounded-lg bg-ink-800/50 p-4">
                    <p className="mb-2 text-[11px] uppercase tracking-[0.14em] text-faint">COD collection</p>
                    <p className="text-sm text-paper">Due {formatPKR(shipment.codCollection.amountDuePaisa)} <StatusPill status={shipment.codCollection.status} /></p>
                    {shipment.codCollection.amountCollectedPaisa != null && <p className="text-xs text-muted">Collected {formatPKR(shipment.codCollection.amountCollectedPaisa)} · net remitted {shipment.codCollection.netRemittedPaisa != null ? formatPKR(shipment.codCollection.netRemittedPaisa) : '—'}</p>}
                    {shipment.codCollection.status === 'AWAITING' && (
                      <div className="mt-2">
                        <AdminActionForm action="/api/admin/cod/collect" label="Record collection" variant="secondary" payload={{ shipmentId: shipment.id, courierCode: shipment.provider?.code ?? 'SANDBOX' }} modalTitle="Record COD collection" fields={[{ kind: 'number', name: 'collectedRupees', label: 'Collected (Rs)', required: true }, { kind: 'number', name: 'deductionRupees', label: 'Courier fee deduction (Rs)', required: true }]} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-faint">No shipment booked for this sub-order yet.</p>
            )}
          </section>
        );
      })}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-card hairline bg-ink-900/70 p-5">
          <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-faint">Payments ({order.payments.length})</p>
          {order.payments.length === 0 ? (
            <p className="text-sm text-muted">No payment record.</p>
          ) : (
            <div className="space-y-3">
              {order.payments.map((pm) => (
                <div key={pm.id} className="rounded-lg bg-ink-800/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-paper">{pm.method.replace('_', ' ')} · {formatPKR(pm.amountPaisa)}</span>
                    <span className="flex items-center gap-2"><StatusPill status={pm.status} />{(pm.method === 'CARD' || pm.attempts.some((a) => a.provider.startsWith('SANDBOX'))) && <Badge tone="warning">SANDBOX</Badge>}</span>
                  </div>
                  {pm.reference && <p className="text-xs text-muted">ref: <span className="font-mono">{pm.reference}</span></p>}
                  {pm.rejectionReason && <p className="text-xs text-danger">Rejected: {pm.rejectionReason}</p>}
                  <Link href={`/admin/payments?focus=${pm.id}`} className="text-xs text-info hover:underline">Verification desk →</Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-card hairline bg-ink-900/70 p-5">
          <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-faint">Internal notes & status trail</p>
          {order.statusEvents.length === 0 && order.refunds.length === 0 && order.returnRequests.length === 0 ? (
            <EmptyState title="Nothing logged yet" />
          ) : (
            <div className="space-y-2">
              {order.returnRequests.map((r) => (
                <div key={r.id} className="flex items-center justify-between text-sm">
                  <span>Return <Link href={`/admin/returns?focus=${r.id}`} className="font-mono text-info hover:underline">{r.returnNo}</Link></span>
                  <StatusPill status={r.status} />
                </div>
              ))}
              {order.refunds.map((r) => (
                <div key={r.id} className="flex items-center justify-between text-sm">
                  <span>Refund {formatPKR(r.amountPaisa)}</span>
                  <StatusPill status={r.status} />
                </div>
              ))}
              {order.statusEvents.map((e) => (
                <div key={e.id} className="text-xs">
                  <span className="text-faint">{e.createdAt.toISOString().slice(0, 16).replace('T', ' ')} · [{e.actorRole}] · {e.field}: {e.fromValue ?? '—'} → {e.toValue}</span>
                  {e.note && <p className="text-muted">{e.note}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
