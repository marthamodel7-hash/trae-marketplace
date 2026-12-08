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

const sortPillBase = 'rounded-none border border-signal/20 px-4 py-2 text-xs font-bold uppercase tracking-widest transition-colors';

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
    <div className="mx-auto max-w-7xl px-6 py-16 md:px-8 md:py-24">
      <nav className="text-xs font-bold uppercase tracking-widest text-white/40" aria-label="Breadcrumb">
        <Link href="/categories" className="transition-colors hover:text-white">
          Categories
        </Link>
        {cat.parent && (
          <>
            {' / '}
            <Link href={`/categories/${cat.parent.slug}`} className="transition-colors hover:text-white">
              {cat.parent.name}
            </Link>
          </>
        )}
        <span className="text-white/60"> / {cat.name}</span>
      </nav>
      <div className="mb-12 mt-6 flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-4">
          <p className="text-xs font-bold uppercase tracking-[0.4em] text-white/60">Collection</p>
          <h1 className="font-display text-4xl uppercase tracking-tighter text-white md:text-6xl">{cat.name}</h1>
          <div className="h-1 w-20 bg-white" />
          <p className="text-sm text-white/60">
            {total} {total === 1 ? 'piece' : 'pieces'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2" aria-label="Sort products">
          {SORTS.map((s) => (
            <Link
              key={s.value}
              href={buildQuery(path, base, { sort: s.value === 'new' ? null : s.value, page: null })}
              className={
                s.value === sort
                  ? `${sortPillBase} border-signal bg-signal text-white`
                  : `${sortPillBase} text-white/60 hover:border-signal/60 hover:text-white`
              }
            >
              {s.label}
            </Link>
          ))}
        </div>
      </div>

      {cat.children.length > 0 && (
        <div className="mb-10 flex flex-wrap gap-2">
          {cat.children.map((ch) => (
            <Link key={ch.slug} href={`/categories/${ch.slug}`} className="rounded-none border border-signal/20 px-4 py-2 text-xs font-bold uppercase tracking-widest text-white/60 transition-colors hover:border-signal hover:bg-signal hover:text-white">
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
                <Link href={buildQuery(path, base, { sort: sort === 'new' ? null : sort, page: String(page - 1) })} className={`${sortPillBase} text-white/60 hover:border-signal/60 hover:text-white`}>
                  Prev
                </Link>
              )}
              {page < totalPages && (
                <Link href={buildQuery(path, base, { sort: sort === 'new' ? null : sort, page: String(page + 1) })} className={`${sortPillBase} text-white/60 hover:border-signal/60 hover:text-white`}>
                  Next
                </Link>
              )}
              <span className="px-2 text-xs font-bold uppercase tracking-widest text-white/40">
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
        <div className="mx-auto max-w-7xl px-6 py-16 md:px-8 md:py-24">
          <div className="h-8 w-40 animate-pulse rounded-none bg-white/10" />
          <div className="mt-10">
            <ProductGridSkeleton />
          </div>
        </div>
      }
    >
      <CategoryInner params={params} searchParams={searchParams} />
    </Suspense>
  );
}
