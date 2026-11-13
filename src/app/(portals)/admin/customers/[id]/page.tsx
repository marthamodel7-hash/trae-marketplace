import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { recordAudit } from '@/lib/audit';
import { PageHeader, StatCard } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr } from '@/components/ui/table';
import { AdminActionForm } from '../../_components/action-form';
import { reqIpFromHeaders } from '../../_lib/nav-helper';

export const dynamic = 'force-dynamic';

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminPage();
  const { id } = await params;
  const ip = await reqIpFromHeaders();

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] },
      orders: { include: { subOrders: { select: { fulfillmentStatus: true } } }, orderBy: { placedAt: 'desc' }, take: 50 },
    },
  });
  if (!user || user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') notFound();

  await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'CUSTOMER_VIEWED', entityType: 'User', entityId: user.id, meta: { email: user.email }, ip });

  const lifetime = user.orders.reduce((a, o) => a + o.totalPaisa, 0);

  return (
    <div>
      <div className="mb-4">
        <Link href="/admin/customers" className="text-xs text-white hover:underline">← All customers</Link>
      </div>
      <PageHeader
        title={user.name}
        body={`${user.email} · joined ${user.createdAt.toISOString().slice(0, 10)}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusPill status={user.status} />
            {user.status === 'SUSPENDED' ? (
              <AdminActionForm action={`/api/admin/customers/${user.id}`} label="Reactivate" variant="primary" payload={{ action: 'REACTIVATE' }} confirmBody="Restore account access?" modalTitle="Reactivate customer" />
            ) : (
              <AdminActionForm action={`/api/admin/customers/${user.id}`} label="Suspend" danger payload={{ action: 'SUSPEND' }} confirmBody="Suspends login and destroys all active sessions." modalTitle="Suspend customer?" />
            )}
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Orders" value={user.orders.length.toLocaleString()} />
        <StatCard label="Lifetime spend" value={formatUSD(lifetime)} />
        <StatCard label="Addresses" value={user.addresses.length.toLocaleString()} />
        <StatCard label="Phone" value={user.phone ?? '—'} />
      </div>

      <section className="mb-6 rounded-card hairline bg-black/70 p-5">
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Addresses (full detail — admin access is audit-logged)</p>
        {user.addresses.length === 0 ? (
          <p className="text-sm text-white/60">No saved addresses.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {user.addresses.map((a) => (
              <div key={a.id} className="rounded-none bg-black p-3 text-xs">
                <p className="text-sm text-white">{a.recipient} {a.isDefault && <span className="text-white">· default</span>}</p>
                <p className="text-white/60">{a.phone}</p>
                <p className="text-white/60">{a.line1}{a.line2 ? `, ${a.line2}` : ''}</p>
                <p className="text-white/60">{a.city}, {a.province} {a.postalCode ?? ''}</p>
                {a.label && <p className="mt-1 text-white/40">“{a.label}”</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Orders</p>
        {user.orders.length === 0 ? (
          <EmptyState title="No orders yet" />
        ) : (
          <Table head={['Order #', 'Total', 'Payment', 'Status', 'Placed']}>
            {user.orders.map((o) => (
              <Tr key={o.id}>
                <Td><Link href={`/admin/orders/${o.id}`} className="font-mono text-sm text-white hover:underline">{o.orderNo}</Link></Td>
                <Td className="tabular-nums">{formatUSD(o.totalPaisa)}</Td>
                <Td><StatusPill status={o.paymentStatus} /></Td>
                <Td><StatusPill status={o.status} /></Td>
                <Td className="text-xs tabular-nums">{o.placedAt.toISOString().slice(0, 10)}</Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}
