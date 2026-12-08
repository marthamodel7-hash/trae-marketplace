import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { Check, Package, MapPin, CreditCard, Landmark, Banknote } from 'lucide-react';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { SETTINGS_KEYS } from '@/lib/enums';
import { getSetting } from '@/lib/settings';
import { formatUSD } from '@/lib/money';
import { StatusPill } from '@/components/ui/primitives';
import { SandboxConfirmButton } from '../../_components/sandbox-confirm-button';
import { BankProofUpload } from '../../_components/bank-proof-upload';

export const metadata = { title: 'Order confirmed — Diesel Dolls' };

type AddressSnapshot = {
  recipient?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
};

function parseAddress(raw: string): AddressSnapshot {
  try {
    return JSON.parse(raw) as AddressSnapshot;
  } catch {
    return {};
  }
}

export default async function CheckoutSuccessPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNo: string }>;
  searchParams: Promise<{ placed?: string }>;
}) {
  const { orderNo } = await params;
  const { placed } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/auth/login?next=/checkout/${encodeURIComponent(orderNo)}`);

  const order = await prisma.order.findFirst({
    where: { orderNo, userId: user.id },
    include: {
      items: { orderBy: { id: 'asc' } },
      subOrders: {
        orderBy: { vendorOrderNo: 'asc' },
        include: {
          vendor: { select: { storeName: true, slug: true } },
          // VendorOrderItem links to OrderItem only via the scalar orderItemId.
          items: true,
          shipments: { orderBy: { bookedAt: 'desc' }, take: 1, include: { provider: { select: { name: true } } } },
        },
      },
      payments: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
  if (!order) notFound();

  const orderItemById = new Map(order.items.map((oi) => [oi.id, oi]));

  const payment = order.payments[0] ?? null;
  const addr = parseAddress(order.addressSnapshot);
  const isPlaced = placed === '1';

  const bankInstructions =
    order.paymentMethod === 'BANK_TRANSFER' && payment && payment.status !== 'VERIFIED'
      ? ((await getSetting<string>(SETTINGS_KEYS.BANK_TRANSFER_INSTRUCTIONS)) ?? null)
      : null;

  const cardSandboxPending =
    order.paymentMethod === 'CARD' && order.status === 'PENDING_PAYMENT' && payment?.status === 'PENDING';

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      {isPlaced && (
        <div className="mb-8 flex items-center gap-3 rounded-none border-signal/20 bg-white/[0.06] px-5 py-4 animate-fade-up">
          <span className="flex size-9 items-center justify-center rounded-none bg-white/15 text-white">
            <Check className="size-4.5" strokeWidth={1.75} />
          </span>
          <div>
            <p className="font-display text-base uppercase tracking-tight text-white">Order placed.</p>
            <p className="text-xs text-white/60">A confirmation is in your account — the vendors have been notified.</p>
          </div>
        </div>
      )}

      {/* ---- Master order card ---- */}
      <section className="rounded-none border-signal/20 bg-white/[0.02] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.4em] text-white/40">Order reference</p>
            <h1 className="mt-1 font-display text-2xl uppercase tracking-tight text-white tabular-nums">{order.orderNo}</h1>
            <p className="mt-1 text-xs text-white/60">
              Placed {new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(order.placedAt)}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <StatusPill status={order.status} />
            <StatusPill status={order.paymentStatus} />
          </div>
        </div>

        <dl className="mt-6 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 size-4 shrink-0 text-white" />
            <div>
              <dt className="text-xs font-bold uppercase tracking-widest text-white/40">Delivering to</dt>
              <dd className="mt-0.5 leading-relaxed text-white/60">
                <span className="block text-white">{addr.recipient ?? order.addressSnapshot}</span>
                {addr.line1 && <span className="block">{addr.line1}{addr.line2 ? `, ${addr.line2}` : ''}</span>}
                {addr.city && (
                  <span className="block">
                    {addr.city}
                    {addr.state ? `, ${addr.state}` : ''}
                    {addr.postalCode ? ` ${addr.postalCode}` : ''}
                  </span>
                )}
                {addr.phone && <span className="block">{addr.phone}</span>}
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CreditCard className="mt-0.5 size-4 shrink-0 text-white" />
            <div>
              <dt className="text-xs font-bold uppercase tracking-widest text-white/40">Payment</dt>
              <dd className="mt-0.5 text-white/60">
                {order.paymentMethod === 'COD' && 'Cash on delivery'}
                {order.paymentMethod === 'BANK_TRANSFER' && 'Bank transfer / IBFT'}
                {order.paymentMethod === 'CARD'}
                {order.paymentMethod === 'CARD' && (
                  <span className="ml-2 rounded-none bg-warning/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-warning">
                    sandbox
                  </span>
                )}
                <span className="block">Total {formatUSD(order.totalPaisa)}</span>
              </dd>
            </div>
          </div>
        </dl>

        {/* Totals */}
        <div className="mt-6 space-y-1.5 border-t border-signal/20 pt-4 text-sm">
          <div className="flex justify-between text-white/60">
            <span>Items</span>
            <span className="tabular-nums">{formatUSD(order.subtotalPaisa)}</span>
          </div>
          <div className="flex justify-between text-white/60">
            <span>Shipping ({order.subOrders.length} {order.subOrders.length === 1 ? 'shipment' : 'shipments'})</span>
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

      {/* ---- Payment follow-up blocks ---- */}
      {bankInstructions && (
        <section className="mt-6 rounded-none border-signal/20 bg-white/[0.02] p-6">
          <h2 className="flex items-center gap-2 font-display text-base uppercase tracking-tight text-white">
            <Landmark className="size-4 text-white" /> Complete your bank transfer
          </h2>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-white/60">{bankInstructions}</p>
          <BankProofUpload orderNo={order.orderNo} />
          <p className="mt-4 rounded-none bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
            Your order stays on hold until our team verifies the payment. Reference {payment?.reference || order.orderNo} helps us match it faster.
          </p>
        </section>
      )}

      {order.paymentMethod === 'COD' && (
        <section className="mt-6 rounded-none border-signal/20 bg-white/[0.02] p-6">
          <h2 className="flex items-center gap-2 font-display text-base uppercase tracking-tight text-white">
            <Banknote className="size-4 text-white" /> Pay on delivery
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-white/60">
            Keep {formatUSD(order.totalPaisa)} ready for the courier. Each shipment is paid for when it arrives at your door.
          </p>
        </section>
      )}

      {cardSandboxPending && (
        <section className="mt-6 rounded-none border-signal/20 bg-white/[0.02] p-6">
          <h2 className="flex items-center gap-2 font-display text-base uppercase tracking-tight text-white">
            <CreditCard className="size-4 text-white" /> Card payment
            <span className="rounded-none bg-warning/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-warning">sandbox</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-white/60">
            No real gateway is onboarded yet, so this order lives in the labelled sandbox — no money moves. You can
            simulate a successful payment below, and the order will confirm immediately.
          </p>
          <div className="mt-4">
            <SandboxConfirmButton orderNo={order.orderNo} />
          </div>
        </section>
      )}

      {/* ---- Per-vendor shipment cards ---- */}
      <section className="mt-8">
        <h2 className="mb-3 flex items-center gap-2 font-display text-base uppercase tracking-tight text-white">
          <Package className="size-4 text-white" /> Shipments
        </h2>
        <div className="space-y-4">
          {order.subOrders.map((vo) => (
            <div key={vo.id} className="rounded-none border-signal/20 bg-white/[0.02] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link href={`/store/${vo.vendor.slug}`} className="text-sm font-bold text-white hover:text-white">
                    {vo.vendor.storeName}
                  </Link>
                  <p className="text-xs tabular-nums text-white/40">{vo.vendorOrderNo}</p>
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
                        <span className="text-white/40">{vi.quantity}×</span> {oi.titleSnapshot}
                        <span className="ml-2 text-xs text-white/40">{oi.variantLabel}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-white/60">{formatUSD(oi.lineTotalPaisa)}</span>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-2 flex items-center justify-between border-t border-signal/20 pt-2 text-xs">
                <span className="text-white/40">
                  {vo.shipments[0]
                    ? `Tracking: ${vo.shipments[0].provider?.name ?? 'Courier'} ${vo.shipments[0].trackingCode ?? ''}`
                    : 'Awaiting dispatch — the store packs and hands over to a courier.'}
                </span>
                <span className="tabular-nums text-white/60">Shipping {formatUSD(vo.shippingPaisa)}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/account/orders/${order.id}`} className="text-sm text-white hover:underline">
          View full order in your account
        </Link>
        <Link href="/shop" className="text-sm text-white/60 hover:text-white">
          Continue shopping →
        </Link>
      </div>
    </div>
  );
}
