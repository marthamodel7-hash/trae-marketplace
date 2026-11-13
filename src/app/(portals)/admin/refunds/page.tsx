import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { AdminActionForm } from '../_components/action-form';
import { collectSearchParams, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function RefundsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const status = strParam(sp, 'status');
  const where: Prisma.RefundWhereInput = status ? { status } : {};

  const refunds = await prisma.refund.findMany({
    where,
    include: { order: { select: { id: true, orderNo: true, user: { select: { name: true } } } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return (
    <div>
      <PageHeader title="Refunds" body="Money coming back to custome$Completion requires the actual bank/gateway reference; the order payment status updates automatically." />
      <Toolbar>
        <div className="flex gap-2 text-xs">
          {['', 'REQUESTED', 'APPROVED', 'PROCESSING', 'COMPLETED', 'REJECTED'].map((s) => (
            <Link key={s || 'all'} href={`/admin/refunds${s ? `?status=${s}` : ''}`} className={`rounded-none px-3 py-1 hairline transition-colors ${status === s ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}>
              {s ? s.toLowerCase() : 'all'}
            </Link>
          ))}
        </div>
      </Toolbar>

      {refunds.length === 0 ? (
        <EmptyState title="No refunds" body="Refunds are created by approving returns." />
      ) : (
        <Table head={['Order', 'Customer', 'Amount', 'Reason', 'Method', 'Status', 'Bank ref', 'Created', 'Action']}>
          {refunds.map((r) => (
            <Tr key={r.id}>
              <Td><Link href={`/admin/orders/${r.order.id}`} className="font-mono text-sm text-white hover:underline">{r.order.orderNo}</Link></Td>
              <Td>{r.order.user.name}</Td>
              <Td className="tabular-nums">{formatUSD(r.amountPaisa)}</Td>
              <Td className="max-w-56 truncate text-xs">{r.reason}</Td>
              <Td className="text-xs">{r.method ?? '—'}</Td>
              <Td><StatusPill status={r.status} /></Td>
              <Td className="font-mono text-xs">{r.bankReference ?? '—'}</Td>
              <Td className="text-xs tabular-nums">{r.createdAt.toISOString().slice(0, 10)}</Td>
              <Td>
                {r.status !== 'COMPLETED' && r.status !== 'REJECTED' && (
                  <AdminActionForm action={`/api/admin/refunds/${r.id}`} label="Complete" variant="primary" modalTitle="Complete refund" fields={[{ kind: 'text', name: 'bankReference', label: 'Bank / transaction reference', required: true }]} confirmBody="Confirms the money actually left the platform account." />
                )}
              </Td>
            </Tr>
          ))}
        </Table>
      )}
    </div>
  );
}
