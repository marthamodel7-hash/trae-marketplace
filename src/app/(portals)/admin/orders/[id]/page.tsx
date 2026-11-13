import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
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
        <Link href="/admin/orders" className="text-xs text-white hover:underline">← All orders</Link>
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
          <div className="rounded-card hairline bg-black/70 p-4 text-sm">
            <p className="mb-2 text-xs font-bold uppercase tracking-widestst text-white/40">Customer</p>
            <Link href={`/admin/customers/${order.user.id}`} className="text-white hover:underline">{order.user.name}</Link>
            <p className="text-xs text-white/60">{order.user.email}</p>
            <p className="text-xs text-white/60">{order.user.phone ?? '—'}</p>
          </div>
          <div className="rounded-card hairline bg-black/70 p-4 text-sm">
            <p className="mb-2 text-xs font-bold uppercase tracking-widestst text-white/40">Shipping address</p>
            <p className="text-white">{address.recipient ?? '—'}</p>
            <p className="text-xs text-white/60">{address.line1} {address.line2 ?? ''}</p>
            <p className="text-xs text-white/60">{address.city}, {address.province} {address.postalCode ?? ''}</p>
            <p className="text-xs text-white/60">{address.phone}</p>
          </div>
        </div>

        <div className="rounded-card hairline bg-black/70 p-4 text-sm">
          <p className="mb-2 text-xs font-bold uppercase tracking-widestst text-white/40">Totals</p>
          <div className="space-y-1 text-white/60">
            <div className="flex justify-between gap-8"><span>Subtotal</span><span className="tabular-nums text-white">{formatUSD(order.subtotalPaisa)}</span></div>
            <div className="flex justify-between gap-8"><span>Shipping</span><span className="tabular-nums text-white">{formatUSD(order.shippingPaisa)}</span></div>
            {order.discountPaisa > 0 && <div className="flex justify-between gap-8"><span>Discount</span><span className="tabular-nums text-white">− {formatUSD(order.discountPaisa)}</span></div>}
            <div className="mt-1 flex justify-between gap-8 border-t border-hairline pt-1"><span className="text-white">Total</span><span className="tabular-nums text-white">{formatUSD(order.totalPaisa)}</span></div>
          </div>
          <div className="mt-3">
            {cancellable ? (
              <AdminActionForm action={`/api/admin/orders/${order.id}`} label="Cancel whole order" danger payload={{ action: 'CANCEL' }} modalTitle="Cancel this order?" fields={[{ kind: 'textarea', name: 'reason', label: 'Reason', required: true }]} confirmBody="Restocks all variants and notifies customer + vendo$Cancellation ledger posts only for sub-orders whose SALE already posted." />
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
          <section key={s.id} className="mb-6 rounded-card hairline bg-black/70 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-white">
                  <Link href={`/admin/vendors/${s.vendor.id}`} className="hover:underline">{s.vendor.storeName}</Link>{' '}
                  <span className="font-mono text-xs text-white/40">{s.vendorOrderNo}</span>
                </p>
                <p className="text-xs text-white/60">items {formatUSD(s.itemsTotalPaisa)} · shipping {formatUSD(s.shippingPaisa)}</p>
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
                    <Td><Link href={`/products/${it.product.slug}`} className="text-white hover:underline">{it.titleSnapshot}</Link></Td>
                    <Td>{it.variantLabel}</Td>
                    <Td className="tabular-nums">{vi.quantity}{it.refundedQuantity > 0 && <Badge tone="danger" className="ml-2">{it.refundedQuantity} refunded</Badge>}</Td>
                    <Td className="tabular-nums">{formatUSD(it.unitPricePaisa)}</Td>
                    <Td className="tabular-nums">{formatUSD(it.lineTotalPaisa)}</Td>
                    <Td className="tabular-nums text-xs">{(it.commissionBps / 100).toFixed(2)}%</Td>
                  </Tr>
                );
              })}
            </Table>

            {shipment ? (
              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-none bg-black p-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-widestst text-white/40">Shipment</p>
                  <p className="text-sm text-white">{shipment.provider?.name ?? 'No provider'} · <span className="font-mono text-xs">{shipment.awbNo ?? 'no AWB'}</span></p>
                  <p className="text-xs text-white/60">Status <StatusPill status={shipment.status} /> {shipment.weightGrams ? `· ${shipment.weightGrams}g` : ''}</p>
                  {shipment.trackingCode && <p className="mt-1 font-mono text-xs text-white/40">{shipment.trackingCode}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <AdminActionForm action="/api/admin/shipping/tracking" label="Add tracking event" variant="secondary" payload={{ action: 'ADD_EVENT', shipmentId: shipment.id }} modalTitle="Manual tracking event" fields={[{ kind: 'select', name: 'status', label: 'Status', required: true, options: ['LABEL_CREATED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED_DELIVERY', 'RETURNED_TO_SENDER', 'EXCEPTION'].map((s2) => ({ value: s2, label: s2.replace(/_/g, ' ') })) }, { kind: 'text', name: 'location', label: 'Location (optional)' }, { kind: 'text', name: 'note', label: 'Note (optional)' }]} />
                    {shipment.provider?.code === 'SANDBOX' && (
                      <AdminActionForm action="/api/admin/shipping/tracking" label="Sync (SANDBOX)" variant="ghost" payload={{ action: 'SYNC_SANDBOX', shipmentId: shipment.id }} confirmBody="Only the SANDBOX adapter is registered — this fabricates a labeled sandbox event, not real courier data." modalTitle="Sandbox tracking sync" />
                    )}
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {shipment.events.map((e) => (
                      <div key={e.id} className="text-xs">
                        <span className={e.source === 'SANDBOX' ? 'text-warning' : 'text-white/60'}>{e.occurredAt.toISOString().slice(0, 16).replace('T', ' ')} · {e.status}{e.location ? ` · ${e.location}` : ''} <span className="text-white/40">[{e.source}]</span></span>
                        {e.note && <p className="text-white/40">{e.note}</p>}
                      </div>
                    ))}
                    {shipment.events.length === 0 && <p className="text-xs text-white/40">No tracking events yet.</p>}
                  </div>
                </div>
                {shipment.codCollection && (
                  <div className="rounded-none bg-black p-4">
                    <p className="mb-2 text-xs font-bold uppercase tracking-widestst text-white/40">COD collection</p>
                    <p className="text-sm text-white">Due {formatUSD(shipment.codCollection.amountDuePaisa)} <StatusPill status={shipment.codCollection.status} /></p>
                    {shipment.codCollection.amountCollectedPaisa != null && <p className="text-xs text-white/60">Collected {formatUSD(shipment.codCollection.amountCollectedPaisa)} · net remitted {shipment.codCollection.netRemittedPaisa != null ? formatUSD(shipment.codCollection.netRemittedPaisa) : '—'}</p>}
                    {shipment.codCollection.status === 'AWAITING' && (
                      <div className="mt-2">
                        <AdminActionForm action="/api/admin/cod/collect" label="Record collection" variant="secondary" payload={{ shipmentId: shipment.id, courierCode: shipment.provider?.code ?? 'SANDBOX' }} modalTitle="Record COD collection" fields={[{ kind: 'number', name: 'collectedRupees', label: 'Collected ($)', required: true }, { kind: 'number', name: 'deductionRupees', label: 'Courier fee deduction ($)', required: true }]} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-white/40">No shipment booked for this sub-order yet.</p>
            )}
          </section>
        );
      })}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-card hairline bg-black/70 p-5">
          <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Payments ({order.payments.length})</p>
          {order.payments.length === 0 ? (
            <p className="text-sm text-white/60">No payment record.</p>
          ) : (
            <div className="space-y-3">
              {order.payments.map((pm) => (
                <div key={pm.id} className="rounded-none bg-black p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-white">{pm.method.replace('_', ' ')} · {formatUSD(pm.amountPaisa)}</span>
                    <span className="flex items-center gap-2"><StatusPill status={pm.status} />{(pm.method === 'CARD' || pm.attempts.some((a) => a.provider.startsWith('SANDBOX'))) && <Badge tone="warning">SANDBOX</Badge>}</span>
                  </div>
                  {pm.reference && <p className="text-xs text-white/60">ref: <span className="font-mono">{pm.reference}</span></p>}
                  {pm.rejectionReason && <p className="text-xs text-danger">Rejected: {pm.rejectionReason}</p>}
                  <Link href={`/admin/payments?focus=${pm.id}`} className="text-xs text-white hover:underline">Verification desk →</Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-card hairline bg-black/70 p-5">
          <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Internal notes & status trail</p>
          {order.statusEvents.length === 0 && order.refunds.length === 0 && order.returnRequests.length === 0 ? (
            <EmptyState title="Nothing logged yet" />
          ) : (
            <div className="space-y-2">
              {order.returnRequests.map((r) => (
                <div key={r.id} className="flex items-center justify-between text-sm">
                  <span>Return <Link href={`/admin/returns?focus=${r.id}`} className="font-mono text-white hover:underline">{r.returnNo}</Link></span>
                  <StatusPill status={r.status} />
                </div>
              ))}
              {order.refunds.map((r) => (
                <div key={r.id} className="flex items-center justify-between text-sm">
                  <span>Refund {formatUSD(r.amountPaisa)}</span>
                  <StatusPill status={r.status} />
                </div>
              ))}
              {order.statusEvents.map((e) => (
                <div key={e.id} className="text-xs">
                  <span className="text-white/40">{e.createdAt.toISOString().slice(0, 16).replace('T', ' ')} · [{e.actorRole}] · {e.field}: {e.fromValue ?? '—'} → {e.toValue}</span>
                  {e.note && <p className="text-white/60">{e.note}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
