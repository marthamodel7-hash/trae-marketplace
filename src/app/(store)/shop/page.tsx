import Link from 'next/link';
import { Suspense } from 'react';
import { prisma } from '@/lib/db';
import { ProductGrid, ProductGridSkeleton } from '@/app/(store)/_components/product-grid';
import { EmptyState, Select } from '@/components/ui/primitives';
import { queryShopPage, categoryIdsForSlug, type ShopSort } from '@/lib/services/catalog';
import { buildQuery, firstParam } from '@/app/(store)/_components/query-utils';

type SP = Record<string, string | string[] | undefined>;

const first = firstParam;

async function filterOptions() {
  const [cats, sizes, colors] = await Promise.all([
    prisma.category.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { name: true, slug: true, parentId: true } }),
    prisma.productVariant.groupBy({ by: ['size'], where: { active: true, product: { status: 'PUBLISHED', deletedAt: null } }, orderBy: { size: 'asc' } }),
    prisma.productVariant.groupBy({ by: ['color'], where: { active: true, product: { status: 'PUBLISHED', deletedAt: null } }, orderBy: { color: 'asc' } }),
  ]);
  return { cats, sizes: sizes.map((s) => s.size), colors: colors.map((c) => c.color) };
}

const SORTS: { value: ShopSort; label: string }[] = [
  { value: 'new', label: 'Newest' },
  { value: 'price_asc', label: 'Price ↑' },
  { value: 'price_desc', label: 'Price ↓' },
  { value: 'popular', label: 'Popular' },
];

async function ShopInner({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = first(sp.q).slice(0, 100);
  const categorySlug = first(sp.category);
  const vendorSlug = first(sp.vendor).slice(0, 80);
  const size = first(sp.size);
  const color = first(sp.color);
  const inStock = sp.inStock === '1';
  const sort = (SORTS.some((s) => s.value === first(sp.sort)) ? first(sp.sort) : 'new') as ShopSort;
  const page = Math.max(1, Number(first(sp.page)) || 1);
  const minDollars = Number(first(sp.minPrice));
  const maxDollars = Number(first(sp.maxPrice));
  const minPrice = Number.isFinite(minDollars) && minDollars > 0 ? Math.round(minDollars * 100) : undefined;
  const maxPrice = Number.isFinite(maxDollars) && maxDollars > 0 ? Math.round(maxDollars * 100) : undefined;
  const categoryIds = categorySlug ? (await categoryIdsForSlug(categorySlug))?.ids : undefined;
  if (categorySlug && !categoryIds) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <EmptyState title="Category not found" body="That category doesn’t exist or is inactive." action={{ label: 'Browse the shop', href: '/shop' }} />
      </div>
    );
  }

  const [{ products, total, totalPages }, opts] = await Promise.all([
    queryShopPage(
      { q: q || undefined, categoryIds, vendorSlug: vendorSlug || undefined, size: size || undefined, color: color || undefined, inStock, minPaisa: minPrice, maxPaisa: maxPrice },
      sort,
      page,
    ),
    filterOptions(),
  ]);

  const baseParams: Record<string, string> = {};
  if (q) baseParams.q = q;
  if (categorySlug) baseParams.category = categorySlug;
  if (vendorSlug) baseParams.vendor = vendorSlug;
  if (size) baseParams.size = size;
  if (color) baseParams.color = color;
  if (inStock) baseParams.inStock = '1';
  if (minPrice) baseParams.minPrice = String(Math.round(minPrice / 100));
  if (maxPrice) baseParams.maxPrice = String(Math.round(maxPrice / 100));

  const hasFilters = Object.keys(baseParams).some((k) => k !== 'sort');
  const topCats = opts.cats.filter((c) => !c.parentId);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl tracking-tight">{q ? `Results for “${q}”` : categorySlug ? topCats.find((c) => c.slug === categorySlug)?.name ?? 'Collection' : 'Shop all'}</h1>
          <p className="mt-1 text-sm text-muted">
            {total} {total === 1 ? 'piece' : 'pieces'} from independent vendors
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-full glass p-1" role="navigation" aria-label="Sort products">
          {SORTS.map((s) => (
            <Link
              key={s.value}
              href={buildQuery('/shop', baseParams, { sort: s.value === 'new' ? null : s.value, page: null })}
              className={
                s.value === sort
                  ? 'rounded-full bg-paper px-3.5 py-1.5 text-xs font-medium text-ink-950'
                  : 'rounded-full px-3.5 py-1.5 text-xs text-muted transition-colors hover:text-paper'
              }
            >
              {s.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
        {/* Filter sidebar — plain GET form, no JS required */}
        <aside aria-label="Filters">
          <form method="get" action="/shop" className="space-y-6">
            {q && <input type="hidden" name="q" value={q} />}
            {vendorSlug && <input type="hidden" name="vendor" value={vendorSlug} />}
            {sort !== 'new' && <input type="hidden" name="sort" value={sort} />}

            <div>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">Category</p>
              <Select name="category" defaultValue={categorySlug} aria-label="Filter by category">
                <option value="">All categories</option>
                {topCats.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">Size</p>
              <Select name="size" defaultValue={size} aria-label="Filter by size">
                <option value="">Any size</option>
                {opts.sizes.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">Colour</p>
              <Select name="color" defaultValue={color} aria-label="Filter by colour">
                <option value="">Any colour</option>
                {opts.colors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">Price ($)</p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  name="minPrice"
                  min={0}
                  defaultValue={minPrice ? Math.round(minPrice / 100) : ''}
                  placeholder="Min"
                  aria-label="Minimum price in dollars"
                  className="w-full rounded-lg border border-hairline bg-ink-800/70 px-2.5 py-2 text-sm text-paper placeholder:text-faint focus:outline-none"
                />
                <span className="text-faint">–</span>
                <input
                  type="number"
                  name="maxPrice"
                  min={0}
                  defaultValue={maxPrice ? Math.round(maxPrice / 100) : ''}
                  placeholder="Max"
                  aria-label="Maximum price in dollars"
                  className="w-full rounded-lg border border-hairline bg-ink-800/70 px-2.5 py-2 text-sm text-paper placeholder:text-faint focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-[13px] text-muted">
              <input type="checkbox" name="inStock" value="1" defaultChecked={inStock} className="size-4 rounded border-hairline bg-ink-800 accent-[#d9b45b]" />
              In stock only
            </label>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="rounded-full bg-paper px-4 py-2 text-[13px] font-medium text-ink-950 transition-colors hover:bg-white"
              >
                Apply filters
              </button>
              {hasFilters && (
                <Link href="/shop" className="text-[13px] text-muted underline-offset-4 hover:text-paper hover:underline">
                  Clear
                </Link>
              )}
            </div>
          </form>
        </aside>

        <div>
          {products.length === 0 ? (
            <EmptyState
              title="Nothing matches those filters"
              body="Try widening the price range or clearing filters."
              action={hasFilters ? { label: 'Clear all filters', href: '/shop' } : undefined}
            />
          ) : (
            <>
              <ProductGrid products={products} />
              {totalPages > 1 && (
                <nav className="mt-12 flex items-center justify-center gap-2" aria-label="Pagination">
                  {page > 1 && (
                    <Link href={buildQuery('/shop', baseParams, { sort: sort === 'new' ? null : sort, page: String(page - 1) })} className="rounded-full px-3.5 py-1.5 text-[13px] text-muted hairline hover:text-paper">
                      Prev
                    </Link>
                  )}
                  {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                    const windowStart = Math.max(1, Math.min(page - 3, totalPages - 6));
                    const p = windowStart + i;
                    return p <= totalPages ? (
                      <Link
                        key={p}
                        href={buildQuery('/shop', baseParams, { sort: sort === 'new' ? null : sort, page: String(p) })}
                        aria-current={p === page ? 'page' : undefined}
                        className={
                          p === page
                            ? 'rounded-full bg-paper px-3.5 py-1.5 text-[13px] font-medium text-ink-950'
                            : 'rounded-full px-3.5 py-1.5 text-[13px] text-muted hover:text-paper'
                        }
                      >
                        {p}
                      </Link>
                    ) : null;
                  })}
                  {page < totalPages && (
                    <Link href={buildQuery('/shop', baseParams, { sort: sort === 'new' ? null : sort, page: String(page + 1) })} className="rounded-full px-3.5 py-1.5 text-[13px] text-muted hairline hover:text-paper">
                      Next
                    </Link>
                  )}
                </nav>
              )}
              <p className="mt-4 text-center text-[11px] text-faint">
                Showing {products.length} of {total} · page {page} of {totalPages}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ShopPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="mb-8 h-8 w-48 animate-pulse rounded bg-ink-800" />
          <ProductGridSkeleton />
        </div>
      }
    >
      <ShopInner searchParams={searchParams} />
    </Suspense>
  );
}
