import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatPKR } from '@/lib/money';
import { PRODUCT_STATUS } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { AdminActionForm } from '../_components/action-form';
import { collectSearchParams, intParam, pager, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const q = strParam(sp, 'q');
  const status = strParam(sp, 'status');
  const vendorId = strParam(sp, 'vendorId');
  const page = intParam(sp, 'page');

  const where = {
    ...(status ? { status } : {}),
    ...(vendorId ? { vendorId } : {}),
    ...(q ? { title: { contains: q } } : {}),
  };

  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: { vendor: { select: { id: true, storeName: true } }, category: { select: { name: true } }, _count: { select: { variants: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 25,
      take: 25,
    }),
  ]);
  const paged = pager(total, page);

  return (
    <div>
      <PageHeader title="Products" body="Catalog across all vendors. Publish/reject pending items in Product Review; archive live ones here." actions={<Link href="/admin/products/review" className="rounded-full bg-info/15 px-4 py-2 text-sm text-info hover:bg-info/25">Review queue →</Link>} />
      <Toolbar>
        <form className="flex flex-wrap gap-2" method="get">
          <input name="q" defaultValue={q} placeholder="Search title…" className="w-56 rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper placeholder:text-faint focus:outline-none" />
          <select name="status" defaultValue={status} className="rounded-lg bg-ink-800/70 hairline px-3 py-2 text-sm text-paper focus:outline-none">
            <option value="">All statuses</option>
            {Object.values(PRODUCT_STATUS).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="submit" className="rounded-lg bg-info/15 px-4 py-2 text-sm text-info hover:bg-info/25">Filter</button>
        </form>
      </Toolbar>

      {products.length === 0 ? (
        <EmptyState title="No products match" />
      ) : (
        <Table head={['Title', 'Vendor', 'Category', 'Price', 'Status', 'Variants', 'Actions']}>
          {products.map((p) => (
            <Tr key={p.id}>
              <Td><Link href={`/products/${p.slug}`} className="text-paper hover:underline">{p.title}</Link></Td>
              <Td><Link href={`/admin/vendors/${p.vendor.id}`} className="text-muted hover:text-paper hover:underline">{p.vendor.storeName}</Link></Td>
              <Td className="text-xs">{p.category.name}</Td>
              <Td className="tabular-nums">{formatPKR(p.basePricePaisa)}</Td>
              <Td><StatusPill status={p.status} /></Td>
              <Td className="tabular-nums">{p._count.variants}</Td>
              <Td>
                <div className="flex gap-2">
                  {p.status !== 'PUBLISHED' && p.status !== 'ARCHIVED' && (
                    <AdminActionForm action={`/api/admin/products/${p.id}`} label="Publish" variant="primary" payload={{ decision: 'PUBLISH' }} confirmBody="Publish directly to the storefront (bypasses version review)?" modalTitle="Publish product" />
                  )}
                  {p.status === 'PUBLISHED' && (
                    <AdminActionForm action={`/api/admin/products/${p.id}`} label="Archive" danger payload={{ decision: 'ARCHIVE' }} confirmBody="Archiving hides the product from the storefront immediately. It remains in past orders." modalTitle="Archive product?" />
                  )}
                </div>
              </Td>
            </Tr>
          ))}
        </Table>
      )}

      {paged.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm text-muted">
          <span>Page {paged.page} / {paged.pages} · {total}</span>
          {paged.page > 1 && <Link href={`/admin/products?${new URLSearchParams({ ...sp, page: String(paged.page - 1) })}`} className="text-info hover:underline">← Prev</Link>}
          {paged.page < paged.pages && <Link href={`/admin/products?${new URLSearchParams({ ...sp, page: String(paged.page + 1) })}`} className="text-info hover:underline">Next →</Link>}
        </div>
      )}
    </div>
  );
}
