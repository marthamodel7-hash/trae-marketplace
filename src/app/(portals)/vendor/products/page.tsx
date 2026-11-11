import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma } from '@/lib/db';
import { formatPKR } from '@/lib/money';
import { PRODUCT_STATUS, VERSION_STATUS } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { Badge, EmptyState, StatusPill } from '@/components/ui/primitives';
import { Table, Tr, Td, Toolbar } from '@/components/ui/table';
import { Button } from '@/components/ui/primitives';
import { vendorWorkspaceGuard } from '@/lib/services/vendor';

export const metadata: Metadata = { title: 'Products' };

const PAGE_SIZE = 25;
const STATUSES = Object.values(PRODUCT_STATUS);

export default async function VendorProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile } = await vendorWorkspaceGuard();
  const sp = await searchParams;
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : '';
  const status = typeof sp.status === 'string' && (STATUSES as string[]).includes(sp.status) ? sp.status : '';
  const page = Math.max(1, Math.floor(Number(sp.page ?? '1')) || 1);

  const where = {
    vendorId: profile.id, // isolation: session-derived vendor only
    deletedAt: null as null,
    ...(q ? { title: { contains: q } } : {}),
    ...(status ? { status } : {}),
  };

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { variants: { select: { stock: true, active: true } }, category: { select: { name: true } } },
    }),
    prisma.product.count({ where }),
  ]);
  const pendingVersionIds = products.length
    ? new Set(
        (
          await prisma.productVersion.findMany({
            where: { productId: { in: products.map((p) => p.id) }, status: VERSION_STATUS.PENDING },
            select: { productId: true },
          })
        ).map((v) => v.productId),
      )
    : new Set<string>();

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => `/vendor/products?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), page: String(p) }).toString()}`;

  return (
    <div>
      <PageHeader
        title="Products"
        body={`${total} product${total === 1 ? '' : 's'}${status ? ` · ${status.toLowerCase()}` : ''}`}
        actions={
          <Link href="/vendor/products/new">
            <Button size="sm">+ New product</Button>
          </Link>
        }
      />

      <Toolbar>
        <form method="GET" action="/vendor/products" className="flex flex-wrap items-center gap-3">
          <input
            name="q"
            defaultValue={q}
            placeholder="Search title…"
            className="h-9 w-52 rounded-lg bg-ink-800/70 hairline px-3 text-sm text-paper placeholder:text-faint focus:outline-none focus:border-signal/50"
          />
          <select
            name="status"
            defaultValue={status}
            className="h-9 rounded-lg bg-ink-800/70 hairline px-3 text-sm text-paper focus:outline-none focus:border-signal/50"
          >
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button type="submit" className="h-9 rounded-full bg-signal/15 px-4 text-sm text-signal hover:bg-signal/25">
            Filter
          </button>
          {(q || status) && (
            <Link href="/vendor/products" className="text-xs text-faint hover:text-paper">
              reset
            </Link>
          )}
        </form>
      </Toolbar>

      {products.length === 0 ? (
        <EmptyState
          title={q || status ? 'No products match the filter' : 'No products yet'}
          body={q || status ? 'Try clearing the search or status filter.' : 'Submit your first product — it goes live after admin approval.'}
          action={!q && !status ? { label: 'Add a product', href: '/vendor/products/new' } : undefined}
        />
      ) : (
        <Table head={['Title', 'Status', 'Price', 'Total stock', 'Updated', '']}>
          {products.map((p) => {
            const stock = p.variants.filter((v) => v.active).reduce((a, v) => a + v.stock, 0);
            return (
              <Tr key={p.id}>
                <Td>
                  <Link href={`/vendor/products/${p.id}`} className="text-paper hover:text-signal">
                    {p.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-faint">{p.category.name}</p>
                </Td>
                <Td>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={p.status} />
                    {pendingVersionIds.has(p.id) && <Badge tone="warning">change pending</Badge>}
                    {p.status === PRODUCT_STATUS.REJECTED && p.rejectionReason && <span className="text-[11px] text-danger">{p.rejectionReason}</span>}
                  </div>
                </Td>
                <Td className="tabular-nums text-paper">{formatPKR(p.basePricePaisa)}</Td>
                <Td className={stock <= 5 ? 'text-warning' : ''}>{stock}</Td>
                <Td className="text-xs">{p.updatedAt.toISOString().slice(0, 10)}</Td>
                <Td>
                  <Link href={`/vendor/products/${p.id}`} className="text-xs text-signal hover:underline">
                    Edit →
                  </Link>
                </Td>
              </Tr>
            );
          })}
        </Table>
      )}

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Link className="text-signal hover:underline" href={href(page - 1)}>← Previous</Link> : <span />}
          <span className="text-xs text-faint">page {page} of {pages}</span>
          {page < pages ? <Link className="text-signal hover:underline" href={href(page + 1)}>Next →</Link> : <span />}
        </div>
      )}
    </div>
  );
}
