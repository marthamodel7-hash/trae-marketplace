import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState, Badge } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { pager, collectSearchParams, intParam, strParam } from '../../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function VendorApplicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const statusFilter = strParam(sp, 'status');
  const page = pager(0, intParam(sp, 'page'));

  const where = statusFilter ? { status: statusFilter } : { status: { in: ['PENDING', 'RESUBMITTED', 'CORRECTIONS_REQUESTED'] } };
  const apps = await prisma.vendorApplication.findMany({
    where,
    include: { vendor: { select: { id: true, storeName: true, legalName: true, slug: true, user: { select: { email: true } }, _count: { select: { documents: true } } } } },
    orderBy: { createdAt: 'asc' },
    skip: page.skip,
    take: page.take,
  });
  const total = await prisma.vendorApplication.count({ where });
  const paged = pager(total, intParam(sp, 'page'));

  return (
    <div>
      <PageHeader title="Vendor Applications" body="Onboarding queue. Applications are decided as a whole; products inside them can be moderated independently." />
      <Toolbar>
        <div className="flex gap-2 text-xs">
          {['', 'PENDING', 'RESUBMITTED', 'CORRECTIONS_REQUESTED', 'APPROVED', 'REJECTED'].map((s) => (
            <Link key={s || 'open'} href={`/admin/vendors/applications${s ? `?status=${s}` : ''}`} className={`rounded-none px-3 py-1 hairline transition-colors ${!statusFilter && !s ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}>
              {s ? s.replace(/_/g, ' ') : 'Needs attention'}
            </Link>
          ))}
        </div>
      </Toolbar>

      {apps.length === 0 ? (
        <EmptyState title="Queue is clear" body="No applications match this filter." />
      ) : (
        <Table head={['Store', 'Legal name', 'Email', 'Docs', 'Submitted', 'Status', '']}>
          {apps.map((a) => (
            <Tr key={a.id}>
              <Td>
                <Link href={`/admin/vendors/applications/${a.id}`} className="text-white hover:underline">{a.vendor.storeName}</Link>
              </Td>
              <Td>{a.vendor.legalName}</Td>
              <Td>{a.vendor.user.email}</Td>
              <Td>
                <span className={a.vendor._count.documents === 0 ? 'text-warning' : ''}>{a.vendor._count.documents}</span>
              </Td>
              <Td className="tabular-nums">{a.createdAt.toISOString().slice(0, 10)}</Td>
              <Td>
                <StatusPill status={a.status} />
                {a.status === 'RESUBMITTED' && <Badge tone="info" className="ml-2">re-submitted</Badge>}
              </Td>
              <Td>
                <Link href={`/admin/vendors/applications/${a.id}`} className="text-white text-sm hover:underline">Review →</Link>
              </Td>
            </Tr>
          ))}
        </Table>
      )}
      {paged.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm text-white/60">
          <span>Page {paged.page} / {paged.pages} · {total} applications</span>
          {paged.page > 1 && <Link href={`/admin/vendors/applications?${new URLSearchParams({ ...sp, page: String(paged.page - 1) })}`} className="text-white hover:underline">← Prev</Link>}
          {paged.page < paged.pages && <Link href={`/admin/vendors/applications?${new URLSearchParams({ ...sp, page: String(paged.page + 1) })}`} className="text-white hover:underline">Next →</Link>}
        </div>
      )}
    </div>
  );
}
