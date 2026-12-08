import Link from 'next/link';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { Skeleton, StatusPill, EmptyState } from '@/components/ui/primitives';

export const metadata = { title: 'Orders — Diesel Dolls account' };

const PAGE_SIZE = 20;

async function Inner({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect('/auth/login?next=/account/orders');
  const pageNum = Math.max(1, Math.min(parseInt(page ?? '1', 10) || 1, 1000));

  const [total, orders] = await Promise.all([
    prisma.order.count({ where: { userId: user.id } }),
    prisma.order.findMany({
      where: { userId: user.id },
      orderBy: { placedAt: 'desc' },
      skip: (pageNum - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        items: { select: { quantity: true } },
        subOrders: { select: { vendor: { select: { storeName: true } } } },
      },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (orders.length === 0) {
    return (
      <EmptyState
        title="No orders yet"
        body="When you buy something it will show up here — with per-store shipments and payment status."
        action={{ label: 'Shop the drop', href: '/shop' }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {orders.map((o) => {
        const itemCount = o.items.reduce((a, i) => a + i.quantity, 0);
        const stores = [...new Set(o.subOrders.map((v) => v.vendor.storeName))];
        return (
          <Link
            key={o.id}
            href={`/account/orders/${o.id}`}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-none border-signal/20 bg-white/[0.02] px-5 py-4 transition-colors hover:bg-white/[0.04]"
          >
            <div className="min-w-0">
              <p className="font-display text-sm uppercase tracking-tight text-white tabular-nums text-white">{o.orderNo}</p>
              <p className="mt-0.5 text-xs text-white/60">
                {new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(o.placedAt)} · {itemCount} item
                {itemCount === 1 ? '' : 's'} · {stores.join(', ')}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <StatusPill status={o.status} />
              <span className="text-sm tabular-nums text-white">{formatUSD(o.totalPaisa)}</span>
            </div>
          </Link>
        );
      })}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-4 pt-4 text-sm">
          {pageNum > 1 && (
            <Link href={`/account/orders?page=${pageNum - 1}`} className="text-white/60 hover:text-white">
              ← Previous
            </Link>
          )}
          <span className="tabular-nums text-white/40">
            Page {pageNum} of {pages}
          </span>
          {pageNum < pages && (
            <Link href={`/account/orders?page=${pageNum + 1}`} className="text-white/60 hover:text-white">
              Next →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export default function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg uppercase tracking-tight text-white">Order history</h2>
        <p className="mt-1 text-sm text-white/60">Each order may split into one shipment per store — open an order for the full picture.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Inner searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
