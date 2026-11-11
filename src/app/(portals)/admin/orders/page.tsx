import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatPKR } from '@/lib/money';
import { ORDER_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { collectSearchParams, intParam, pager, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const q = strParam(sp, 'q');
  const status = strParam(sp, 'status');
  const paymentStatus = strParam(sp, 'paymentStatus');
  const method = strParam(sp, 'method');
  const from = strParam(sp, 'from');
  const to = strParam(sp, 'to');
  const page = intParam(sp, 'page');

  const where: Prisma.OrderWhereInput = {
    ...(status ? { status } : {}),
    ...(paymentStatus ? { paymentStatus } : {}),
    ...(method ? { paymentMethod: method } : {}),
  };
  if (from || to) {
    where.placedAt = {
      ...(from && !Number.isNaN(Date.parse(from)) ? { gte: new Date(from) } : {}),
      ...(to && !Number.isNaN(Date.parse(to)) ? { lte: new Date(`${to}T23:59:59`) } : {}),
    };
  }
  if (q) {
    where.OR = [{ orderNo: { contains: q } }, { user: { email: { contains: q } } }, { user: { name: { contains: q } } }, { subOrders: { some: { vendor: { storeName: { contains: q } } } } }];
  }

  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      include: {
        user: { select: { email: true, name: true } },
        subOrders: { select: { id: true, fulfillmentStatus: true, vendor: { select: { storeName: true } } } },
      },
      orderBy: { placedAt: 'desc' },
      skip: (page - 1) * 25,
      take: 25,
    }),
  ]);
  const paged = pager(total, page);

  return (
    <div>
      <PageHeader title="Orders" body="Master order table. Each order fans out into per-vendor sub-orders with their own shipment and COD state." />
      <Toolbar>
        <form className="flex flex-wrap gap-2" method="get">
          <input name="q" defaultValue={q} placeholder="Order no / customer email / vendor…" className="w-64 rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper placeholder:text-faint focus:outline-none" />
          <select name="status" defaultValue={status} className="rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper focus:outline-none">
            <option value="">Order status</option>
            {Object.values(ORDER_STATUS).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select name="paymentStatus" defaultValue={paymentStatus} className="rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper focus:outline-none">
            <option value="">Payment status</option>
            {Object.values(PAYMENT_STATUS).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select name="method" defaultValue={method} className="rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper focus:outline-none">
            <option value="">Method</option>
            {Object.values(PAYMENT_METHOD).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <input name="from" type="date" defaultValue={from} className="rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper focus:outline-none" />
          <input name="to" type="date" defaultValue={to} className="rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper focus:outline-none" />
          <button type="submit" className="rounded-lg bg-info/15 px-4 py-2 text-sm text-info hover:bg-info/25">Filter</button>
        </form>
      </Toolbar>

      {orders.length === 0 ? (
        <EmptyState title="No orders match these filters" />
      ) : (
        <Table head={['Order #', 'Customer', 'Vendors', 'Total', 'Payment', 'Method', 'Status', 'Placed']}>
          {orders.map((o) => (
            <Tr key={o.id}>
              <Td><Link href={`/admin/orders/${o.id}`} className="font-mono text-sm text-paper hover:underline">{o.orderNo}</Link></Td>
              <Td>
                <div className="text-sm text-paper">{o.user.name}</div>
                <div className="text-xs text-faint">{o.user.email}</div>
              </Td>
              <Td className="text-xs">{o.subOrders.map((s) => s.vendor.storeName).join(', ')}</Td>
              <Td className="tabular-nums">{formatPKR(o.totalPaisa)}</Td>
              <Td><StatusPill status={o.paymentStatus} /></Td>
              <Td className="text-xs">{o.paymentMethod.replace('_', ' ')}</Td>
              <Td><StatusPill status={o.status} /></Td>
              <Td className="text-xs tabular-nums">{o.placedAt.toISOString().slice(0, 10)}</Td>
            </Tr>
          ))}
        </Table>
      )}

      {paged.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm text-muted">
          <span>Page {paged.page} / {paged.pages} · {total} orders</span>
          {paged.page > 1 && <Link href={`/admin/orders?${new URLSearchParams({ ...sp, page: String(paged.page - 1) })}`} className="text-info hover:underline">← Prev</Link>}
          {paged.page < paged.pages && <Link href={`/admin/orders?${new URLSearchParams({ ...sp, page: String(paged.page + 1) })}`} className="text-info hover:underline">Next →</Link>}
        </div>
      )}
    </div>
  );
}
