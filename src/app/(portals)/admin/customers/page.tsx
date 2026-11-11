import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatPKR } from '@/lib/money';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { collectSearchParams, intParam, pager, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const q = strParam(sp, 'q');
  const status = strParam(sp, 'status');
  const page = intParam(sp, 'page');

  const where: Prisma.UserWhereInput = {
    role: 'CUSTOMER',
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ email: { contains: q } }, { name: { contains: q } }, { phone: { contains: q } }] } : {}),
  };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      include: { _count: { select: { orders: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 25,
      take: 25,
    }),
  ]);

  const totals = await prisma.order.groupBy({ by: ['userId'], where: { userId: { in: users.map((u) => u.id) } }, _sum: { totalPaisa: true }, _count: true });
  const spendBy = new Map(totals.map((t) => [t.userId, { spend: t._sum.totalPaisa ?? 0, count: t._count }]));
  const paged = pager(total, page);

  return (
    <div>
      <PageHeader title="Customers" body="Registered buyer accounts with order statistics." />
      <Toolbar>
        <form className="flex flex-wrap gap-2" method="get">
          <input name="q" defaultValue={q} placeholder="Email / name / phone…" className="w-64 rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper placeholder:text-faint focus:outline-none" />
          <select name="status" defaultValue={status} className="rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper focus:outline-none">
            <option value="">All statuses</option>
            {['ACTIVE', 'SUSPENDED', 'PENDING'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="submit" className="rounded-lg bg-info/15 px-4 py-2 text-sm text-info hover:bg-info/25">Filter</button>
        </form>
      </Toolbar>

      {users.length === 0 ? (
        <EmptyState title="No customers match" />
      ) : (
        <Table head={['Name', 'Email', 'Phone', 'Orders', 'Lifetime spend', 'Status', 'Joined']}>
          {users.map((u) => (
            <Tr key={u.id}>
              <Td><Link href={`/admin/customers/${u.id}`} className="text-paper hover:underline">{u.name}</Link></Td>
              <Td>{u.email}</Td>
              <Td className="text-xs">{u.phone ?? '—'}</Td>
              <Td className="tabular-nums">{spendBy.get(u.id)?.count ?? u._count.orders}</Td>
              <Td className="tabular-nums">{formatPKR(spendBy.get(u.id)?.spend ?? 0)}</Td>
              <Td><StatusPill status={u.status} /></Td>
              <Td className="text-xs tabular-nums">{u.createdAt.toISOString().slice(0, 10)}</Td>
            </Tr>
          ))}
        </Table>
      )}

      {paged.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm text-muted">
          <span>Page {paged.page} / {paged.pages} · {total}</span>
          {paged.page > 1 && <Link href={`/admin/customers?${new URLSearchParams({ ...sp, page: String(paged.page - 1) })}`} className="text-info hover:underline">← Prev</Link>}
          {paged.page < paged.pages && <Link href={`/admin/customers?${new URLSearchParams({ ...sp, page: String(paged.page + 1) })}`} className="text-info hover:underline">Next →</Link>}
        </div>
      )}
    </div>
  );
}
