import Link from 'next/link';
import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { formatUSD } from '@/lib/money';
import { SETTINGS_KEYS } from '@/lib/enums';
import { getSetting } from '@/lib/settings';
import { Skeleton, StatusPill, Badge } from '@/components/ui/primitives';
import { SandboxConfirmButton } from '../../../_components/sandbox-confirm-button';
import { BankProofUpload } from '../../../_components/bank-proof-upload';

export const metadata = { title: 'Order — Diesel Dolls account' };

type AddressSnapshot = { recipient?: string; phone?: string; line1?: string; line2?: string; city?: string; state?: string; postalCode?: string };

async function Inner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/auth/login?next=/account/orders/${id}`);

  const order = await prisma.order.findFirst({
    where: { id, userId: user.id },
    include: {
      items: { orderBy: { id: 'asc' } },
      subOrders: {
        orderBy: { vendorOrderNo: 'asc' },
        include: {
          vendor: { select: { storeName: true, slug: true } },
          // VendorOrderItem has only a scalar orderItemId (no orderItem relation) —
          // lines are joined against order.items below.
          items: true,
          shipments: { orderBy: { bookedAt: 'desc' }, include: { provider: { select: { name: true } } } },
        },
      },
      payments: { orderBy: { createdAt: 'desc' } },
      statusEvents: { orderBy: { createdAt: 'desc' }, take: 30 },
      returnRequests: {
        orderBy: { createdAt: 'desc' },
        include: { items: true, vendorOrder: { select: { vendorOrderNo: true } } },
      },
    },
  });
  if (!order) notFound();

  const orderItemById = new Map(order.items.map((oi) => [oi.id, oi]));

  const payment = order.payments[0] ?? null;
  let addr: AddressSnapshot = {};
  try {
    addr = JSON.parse(order.addressSnapshot) as AddressSnapshot;
  } catch {
    /* legacy snapshot */
  }

  const cardSandboxPending = order.paymentMethod === 'CARD' && order.status === 'PENDING_PAYMENT' && payment?.status === 'PENDING';
  const bankAwaiting = order.paymentMethod === 'BANK_TRANSFER' && payment !== null && payment.status === 'AWAITING_VERIFICATION';
  const bankInstructions = bankAwaiting ? ((await getSetting<string>(SETTINGS_KEYS.BANK_TRANSFER_INSTRUCTIONS)) ?? null) : null;

  const fmt = (d: Date) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(d);

  return (
    <div className="space-y-8">
      {/* ---- Master order ---- */}
      <section className="rounded-none border-signal/20 bg-white/[0.02] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl uppercase tracking-tight text-white tabular-nums">{order.orderNo}</h2>
            <p className="mt-1 text-xs text-white/60">Placed {fmt(order.placedAt)}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <StatusPill status={order.status} />
            <StatusPill status={order.paymentStatus} />
          </div>
        </div>

        <div className="mt-5 grid gap-5 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-white/65">Ship to</p>
            <p className="mt-1 leading-relaxed text-white/60">
              <span className="block text-white">{addr.recipient}</span>
              {addr.line1}
              {addr.line2 ? `, ${addr.line2}` : ''}
              <br />
              {addr.city}
              {addr.state ? `, ${addr.state}` : ''}
              {addr.postalCode ? ` ${addr.postalCode}` : ''}
              <br />
              {addr.phone}
            </p>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-white/65">Payment</p>
            <p className="mt-1 text-white/60">
              {order.paymentMethod === 'COD' && 'Cash on delivery'}
              {order.paymentMethod === 'BANK_TRANSFER' && 'Bank transfer / IBFT'}
              {order.paymentMethod === 'CARD' && 'Card '}
              {order.paymentMethod === 'CARD' && (
                <Badge tone="warning" className="ml-1">
                  sandbox
                </Badge>
              )}
              {payment?.reference && order.paymentMethod === 'BANK_TRANSFER' && <span className="block text-xs text-white/65">Ref: {payment.reference}</span>}
            </p>
            {cardSandboxPending && (
              <div className="mt-3">
                <SandboxConfirmButton orderNo={order.orderNo} />
              </div>
            )}
            {bankInstructions && (
              <>
                <p className="mt-2 whitespace-pre-line rounded-none bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">{bankInstructions}</p>
                <BankProofUpload orderNo={order.orderNo} />
              </>
            )}
          </div>
        </div>

        <div className="mt-5 space-y-1.5 border-t border-signal/20 pt-4 text-sm">
          <div className="flex justify-between text-white/60">
            <span>Items</span>
            <span className="tabular-nums">{formatUSD(order.subtotalPaisa)}</span>
          </div>
          <div className="flex justify-between text-white/60">
            <span>Shipping</span>
            <span className="tabular-nums">{formatUSD(order.shippingPaisa)}</span>
          </div>
          {order.discountPaisa > 0 && (
            <div className="flex justify-between text-success">
              <span>Discount</span>
              <span className="tabular-nums">− {formatUSD(order.discountPaisa)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-signal/20 pt-2 font-display text-base uppercase tracking-tight text-white text-white">
            <span>Total</span>
            <span className="tabular-nums">{formatUSD(order.totalPaisa)}</span>
          </div>
        </div>
      </section>

      {/* ---- Per-store shipments ---- */}
      <section>
        <h3 className="mb-3 font-display text-base uppercase tracking-tight text-white">Shipments ({order.subOrders.length})</h3>
        <div className="space-y-4">
          {order.subOrders.map((vo) => {
            const shipment = vo.shipments[0] ?? null;
            return (
              <div key={vo.id} className="rounded-none border-signal/20 bg-white/[0.02] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link href={`/store/${vo.vendor.slug}`} className="text-sm font-bold text-white hover:text-white">
                      {vo.vendor.storeName}
                    </Link>
                    <p className="text-xs tabular-nums text-white/65">{vo.vendorOrderNo}</p>
                  </div>
                  <StatusPill status={vo.fulfillmentStatus} />
                </div>
                <ul className="mt-3 divide-y divide-white/10 text-sm">
                  {vo.items.map((vi) => {
                    const oi = orderItemById.get(vi.orderItemId);
                    if (!oi) return null;
                    return (
                      <li key={vi.id} className="flex items-center justify-between gap-3 py-2">
                        <span className="min-w-0 truncate text-white/60">
                          <span className="shrink-0 text-white/65">{vi.quantity}×</span> <span className="break-words">{oi.titleSnapshot}</span>
                          <span className="ml-2 text-xs text-white/65">{oi.variantLabel}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-white/60">{formatUSD(oi.lineTotalPaisa)}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-signal/20 pt-2 text-xs">
                  <span className="text-white/65">
                    {shipment ? (
                      <>
                        {shipment.provider?.name ?? 'Courier'}
                        {shipment.trackingCode ? ` · ${shipment.trackingCode}` : ''} — {shipment.status.replaceAll('_', ' ')}
                        {shipment.deliveredAt ? ` (${fmt(shipment.deliveredAt)})` : ''}
                      </>
                    ) : (
                      'Awaiting dispatch — the store packs and hands over to a courier.'
                    )}
                  </span>
                  <span className="tabular-nums text-white/60">Shipping {formatUSD(vo.shippingPaisa)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---- Return requests on this order ---- */}
      {order.returnRequests.length > 0 && (
        <section>
          <h3 className="mb-3 font-display text-base uppercase tracking-tight text-white">Returns on this order</h3>
          <div className="space-y-2">
            {order.returnRequests.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-none border-signal/20 bg-white/[0.02] px-4 py-3 text-sm">
                <span className="min-w-0 truncate text-white/60">
                  <span className="tabular-nums text-white">{r.returnNo}</span> · {r.items.map((i) => `${i.quantity}× ${orderItemById.get(i.orderItemId)?.titleSnapshot ?? 'Item'}`).join(', ')} · {r.reasonCode.replaceAll('_', ' ').toLowerCase()}
                </span>
                <StatusPill status={r.status} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ---- Timeline ---- */}
      <section>
        <h3 className="mb-3 font-display text-base uppercase tracking-tight text-white">Order activity</h3>
        <ol className="space-y-3 border-l border-signal/20 pl-4">
          {order.statusEvents.map((ev) => (
            <li key={ev.id} className="relative text-sm">
              <span className="absolute -left-[21px] top-1.5 size-2 rounded-none bg-white/60" />
              <p className="text-white/60">
                <span className="text-white">{ev.toValue.replaceAll('_', ' ')}</span>
                {ev.note ? ` — ${ev.note}` : ''}
              </p>
              <p className="text-xs text-white/65">
                {fmt(ev.createdAt)} · {ev.actorRole.toLowerCase()}
              </p>
            </li>
          ))}
          {order.statusEvents.length === 0 && <li className="text-sm text-white/65">No recorded activity yet.</li>}
        </ol>
      </section>

      <div className="flex flex-wrap gap-4 text-sm">
        <Link href="/account/orders" className="text-white/60 hover:text-white">
          ← All orders
        </Link>
        <Link href="/account/returns" className="text-white hover:underline">
          Start a return
        </Link>
      </div>
    </div>
  );
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Inner params={params} />
    </Suspense>
  );
}
