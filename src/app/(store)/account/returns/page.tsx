import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { FULFILLMENT_STATUS, RETURN_STATUS, SETTINGS_KEYS } from '@/lib/enums';
import { getSetting } from '@/lib/settings';
import { Skeleton, StatusPill, EmptyState } from '@/components/ui/primitives';
import { ReturnRequestForm, type EligibleReturnItem } from '../../_components/return-request-form';

export const metadata = { title: 'Returns — Diesel Dolls account' };

const OPEN_STATUSES = [
  RETURN_STATUS.REQUESTED,
  RETURN_STATUS.UNDER_REVIEW,
  RETURN_STATUS.ADDITIONAL_INFO_REQUESTED,
  RETURN_STATUS.APPROVED,
  RETURN_STATUS.REFUND_INITIATED,
];

async function Inner() {
  const user = await getCurrentUser();
  if (!user) redirect('/auth/login?next=/account/returns');

  const policyDays = ((await getSetting<number>(SETTINGS_KEYS.RETURN_POLICY_DAYS)) ?? 7);
  // eslint-disable-next-line react-hooks/purity -- Server-only eligibility needs current request time, not a module snapshot.
  const now = Date.now();

  const [deliveredSubs, priorClaims, requests] = await Promise.all([
    prisma.vendorOrder.findMany({
      where: { order: { userId: user.id }, fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED },
      orderBy: { placedAt: 'desc' },
      take: 60,
      include: {
        order: { select: { orderNo: true } },
        vendor: { select: { storeName: true } },
        // VendorOrderItem links to OrderItem only via the scalar orderItemId —
        // the full rows are fetched in a second step below.
        items: true,
        shipments: { where: { status: 'DELIVERED' }, orderBy: { deliveredAt: 'desc' }, take: 1, select: { deliveredAt: true } },
      },
    }),
    prisma.returnItem.findMany({
      where: { request: { userId: user.id, status: { in: OPEN_STATUSES } } },
      select: { orderItemId: true, quantity: true },
    }),
    prisma.returnRequest.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        items: true,
        order: { select: { orderNo: true, id: true } },
        vendorOrder: { select: { vendorOrderNo: true, vendor: { select: { storeName: true } } } },
      },
    }),
  ]);

  const orderItemIds = [
    ...new Set([
      ...deliveredSubs.flatMap((vo) => vo.items.map((vi) => vi.orderItemId)),
      ...requests.flatMap((r) => r.items.map((i) => i.orderItemId)),
    ]),
  ];
  const orderItemRows = orderItemIds.length
    ? await prisma.orderItem.findMany({
        where: { id: { in: orderItemIds }, order: { userId: user.id } },
        select: { id: true, titleSnapshot: true, variantLabel: true, quantity: true, refundedQuantity: true },
      })
    : [];
  const orderItemById = new Map(orderItemRows.map((oi) => [oi.id, oi]));

  const claimed = new Map<string, number>();
  for (const c of priorClaims) claimed.set(c.orderItemId, (claimed.get(c.orderItemId) ?? 0) + c.quantity);
  const eligible: EligibleReturnItem[] = [];
  for (const vo of deliveredSubs) {
    const deliveredAt = vo.shipments[0]?.deliveredAt ?? null;
    if (!deliveredAt) continue;
    const daysLeft = Math.ceil((deliveredAt.getTime() + policyDays * 86_400_000 - now) / 86_400_000);
    if (daysLeft < 0) continue;
    for (const vi of vo.items) {
      const oi = orderItemById.get(vi.orderItemId);
      if (!oi) continue;
      const available = oi.quantity - oi.refundedQuantity - (claimed.get(oi.id) ?? 0);
      if (available < 1) continue;
      eligible.push({ orderItemId: oi.id, titleSnapshot: oi.titleSnapshot, variantLabel: oi.variantLabel, availableQty: available, orderNo: vo.order.orderNo, storeName: vo.vendor.storeName, daysLeft });
    }
  }

  return (
    <div className="space-y-10">
      <section className="space-y-5">
        <div>
          <h2 className="font-display text-lg uppercase tracking-tight text-white">Open a return</h2>
          <p className="mt-1 text-sm leading-relaxed text-white/60">
            Returns are accepted within {policyDays} days of delivery, per item. Once submitted, our team reviews the request and
            refunds the item&apos;s value (minus courier handling) to the original payment route.
          </p>
        </div>
        <ReturnRequestForm eligible={eligible} policyDays={policyDays} />
      </section>

      <section className="border-t border-signal/20 pt-8">
        <h2 className="mb-4 font-display text-lg uppercase tracking-tight text-white">Your return requests</h2>
        {requests.length === 0 ? (
          <EmptyState title="No returns yet" body="Open a return above if something didn&apos;t work out." />
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div key={r.id} className="rounded-none border-signal/20 bg-white/[0.02] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-sm uppercase tracking-tight text-white tabular-nums text-white">{r.returnNo}</p>
                    <p className="mt-0.5 text-xs text-white/60">
                      {r.vendorOrder.vendor.storeName} · sub-order {r.vendorOrder.vendorOrderNo} ·{' '}
                      <Link href={`/account/orders/${r.order.id}`} className="text-white hover:underline tabular-nums">
                        {r.order.orderNo}
                      </Link>
                    </p>
                  </div>
                  <StatusPill status={r.status} />
                </div>
                <ul className="mt-3 text-[13px] leading-relaxed text-white/60">
                  {r.items.map((i) => {
                    const oi = orderItemById.get(i.orderItemId);
                    if (!oi) return null;
                    return (
                      <li key={i.id}>
                        <span className="break-words">{i.quantity}× {oi.titleSnapshot}</span> — {i.reason?.replaceAll('_', ' ').toLowerCase() ?? r.reasonCode.replaceAll('_', ' ').toLowerCase()}
                      </li>
                    );
                  })}
                </ul>
                {r.description && <p className="mt-2 text-xs text-white/65">&ldquo;{r.description}&rdquo;</p>}
                {r.adminNote && (
                  <p className="mt-2 rounded-none bg-white/[0.04] px-3 py-2 text-xs text-white/60">
                    <span className="text-white/65">From our team:</span> {r.adminNote}
                  </p>
                )}
                <p className="mt-2 text-xs text-white/65">Opened {new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(r.createdAt)}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function ReturnsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Inner />
    </Suspense>
  );
}
