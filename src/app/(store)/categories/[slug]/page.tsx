import Link from 'next/link';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { queryShopPage, type ShopSort } from '@/lib/services/catalog';
import { ProductGrid, ProductGridSkeleton } from '@/app/(store)/_components/product-grid';
import { EmptyState } from '@/components/ui/primitives';
import { buildQuery, firstParam } from '@/app/(store)/_components/query-utils';

type SP = Record<string, string | string[] | undefined>;

const SORTS: { value: ShopSort; label: string }[] = [
  { value: 'new', label: 'Newest' },
  { value: 'price_asc', label: 'Price ↑' },
  { value: 'price_desc', label: 'Price ↓' },
  { value: 'popular', label: 'Popular' },
];

async function CategoryInner({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const cat = await prisma.category.findFirst({
    where: { slug, active: true },
    select: {
      id: true,
      name: true,
      parent: { select: { name: true, slug: true } },
      children: { where: { active: true }, orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, slug: true } },
    },
  });
  if (!cat) notFound();

  const ids = [cat.id, ...cat.children.map((c) => c.id)];
  const size = firstParam(sp.size);
  const inStock = sp.inStock === '1';
  const sort = (SORTS.some((s) => s.value === firstParam(sp.sort)) ? firstParam(sp.sort) : 'new') as ShopSort;
  const page = Math.max(1, Number(firstParam(sp.page)) || 1);

  const { products, total, totalPages } = await queryShopPage({ categoryIds: ids, size: size || undefined, inStock }, sort, page);

  const base: Record<string, string> = {};
  if (size) base.size = size;
  if (inStock) base.inStock = '1';
  const path = `/categories/${slug}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <nav className="text-xs text-faint" aria-label="Breadcrumb">
        <Link href="/categories" className="hover:text-paper">
          Categories
        </Link>
        {cat.parent && (
          <>
            {' / '}
            <Link href={`/categories/${cat.parent.slug}`} className="hover:text-paper">
              {cat.parent.name}
            </Link>
          </>
        )}
        <span className="text-muted"> / {cat.name}</span>
      </nav>
      <div className="mt-4 mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl tracking-tight">{cat.name}</h1>
          <p className="mt-1 text-sm text-muted">
            {total} {total === 1 ? 'piece' : 'pieces'}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-full glass p-1" aria-label="Sort products">
          {SORTS.map((s) => (
            <Link
              key={s.value}
              href={buildQuery(path, base, { sort: s.value === 'new' ? null : s.value, page: null })}
              className={
                s.value === sort
                  ? 'rounded-full bg-paper px-3.5 py-1.5 text-xs font-medium text-ink-950'
                  : 'rounded-full px-3.5 py-1.5 text-xs text-muted hover:text-paper'
              }
            >
              {s.label}
            </Link>
          ))}
        </div>
      </div>

      {cat.children.length > 0 && (
        <div className="mb-8 flex flex-wrap gap-2">
          {cat.children.map((ch) => (
            <Link key={ch.slug} href={`/categories/${ch.slug}`} className="rounded-full border border-hairline px-3.5 py-1.5 text-xs text-muted transition-colors hover:border-signal/40 hover:text-paper">
              {ch.name}
            </Link>
          ))}
        </div>
      )}

      {products.length === 0 ? (
        <EmptyState title="Nothing here yet" body="This collection has no published pieces at the moment." action={{ label: 'Shop everything', href: '/shop' }} />
      ) : (
        <>
          <ProductGrid products={products} />
          {totalPages > 1 && (
            <nav className="mt-12 flex items-center justify-center gap-2" aria-label="Pagination">
              {page > 1 && (
                <Link href={buildQuery(path, base, { sort: sort === 'new' ? null : sort, page: String(page - 1) })} className="rounded-full px-3.5 py-1.5 text-[13px] text-muted hairline hover:text-paper">
                  Prev
                </Link>
              )}
              {page < totalPages && (
                <Link href={buildQuery(path, base, { sort: sort === 'new' ? null : sort, page: String(page + 1) })} className="rounded-full px-3.5 py-1.5 text-[13px] text-muted hairline hover:text-paper">
                  Next
                </Link>
              )}
              <span className="px-2 text-xs text-faint">
                page {page} / {totalPages}
              </span>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

export default function CategoryPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="h-8 w-40 animate-pulse rounded bg-ink-800" />
          <div className="mt-8">
            <ProductGridSkeleton />
          </div>
        </div>
      }
    >
      <CategoryInner params={params} searchParams={searchParams} />
    </Suspense>
  );
}
