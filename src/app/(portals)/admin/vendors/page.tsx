import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { collectSearchParams, intParam, pager, strParam } from '../_lib/queries';

function maskedIban(enc: string | null): string {
  if (!enc) return '—';
  try {
    const parts = enc.split('.');
    return parts.length === 3 ? '•••• (on file)' : '—';
  } catch {
    return '••••';
  }
}

export const dynamic = 'force-dynamic';

export default async function VendorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const q = strParam(sp, 'q');
  const status = strParam(sp, 'status');
  const page = intParam(sp, 'page');

  const where = {
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ storeName: { contains: q } }, { legalName: { contains: q } }, { slug: { contains: q } }, { user: { email: { contains: q } } }] } : {}),
  };

  const [total, vendors] = await Promise.all([
    prisma.vendorProfile.count({ where }),
    prisma.vendorProfile.findMany({
      where,
      include: { user: { select: { email: true } }, _count: { select: { products: true, applications: true } } },
      orderBy: { appliedAt: 'desc' },
      skip: (page - 1) * 25,
      take: 25,
    }),
  ]);
  const paged = pager(total, page);

  return (
    <div>
      <PageHeader title="Vendors" body="Directory of all seller profiles. Pending onboarding lives in Applications." />
      <Toolbar>
        <form className="flex flex-wrap gap-2" method="get">
          <input name="q" defaultValue={q} placeholder="Search store, legal name, email…" className="w-64 rounded-none bg-black hairline px-3 py-2 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-white/50" />
          <select name="status" defaultValue={status} className="rounded-none bg-black hairline px-3 py-2 text-sm text-white focus:outline-none">
            <option value="">All statuses</option>
            {['PENDING', 'APPROVED', 'REJECTED', 'CORRECTIONS_REQUESTED', 'SUSPENDED'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button type="submit" className="rounded-none bg-white/15 px-4 py-2 text-sm text-white hover:bg-white/25">Filter</button>
        </form>
      </Toolbar>

      {vendors.length === 0 ? (
        <EmptyState title="No vendors match" />
      ) : (
        <Table head={['Store', 'Legal name', 'Email', 'Bank acct', 'Products', 'Status', 'Since']}>
          {vendors.map((v) => (
            <Tr key={v.id}>
              <Td>
                <Link href={`/admin/vendors/${v.id}`} className="text-white hover:underline">{v.storeName}</Link>
              </Td>
              <Td>{v.legalName}</Td>
              <Td>{v.user.email}</Td>
              <Td className="font-mono text-xs">{maskedIban(v.iban)}</Td>
              <Td className="tabular-nums">{v._count.products}</Td>
              <Td><StatusPill status={v.status} /></Td>
              <Td className="tabular-nums text-xs">{v.appliedAt.toISOString().slice(0, 10)}</Td>
            </Tr>
          ))}
        </Table>
      )}

      {paged.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm text-white/60">
          <span>Page {paged.page} / {paged.pages} · {total} vendors</span>
          {paged.page > 1 && <Link href={`/admin/vendors?${new URLSearchParams({ ...sp, page: String(paged.page - 1) })}`} className="text-white hover:underline">← Prev</Link>}
          {paged.page < paged.pages && <Link href={`/admin/vendors?${new URLSearchParams({ ...sp, page: String(paged.page + 1) })}`} className="text-white hover:underline">Next →</Link>}
        </div>
      )}
    </div>
  );
}
