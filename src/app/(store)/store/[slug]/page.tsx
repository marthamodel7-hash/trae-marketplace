import Link from 'next/link';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { VENDOR_STATUS } from '@/lib/enums';
import { queryShopPage, categoryIdsForSlug } from '@/lib/services/catalog';
import { getFeaturedProductIds } from '@/lib/services/vendor';
import { ProductGrid, ProductGridSkeleton } from '@/app/(store)/_components/product-grid';
import { EmptyState, Select } from '@/components/ui/primitives';
import { buildQuery, firstParam } from '@/app/(store)/_components/query-utils';

type SP = Record<string, string | string[] | undefined>;

async function StoreInner({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;

  const vendor = await prisma.vendorProfile.findFirst({
    where: { slug, status: VENDOR_STATUS.APPROVED },
    select: {
      id: true,
      storeName: true,
      description: true,
      logoKey: true,
      bannerKey: true,
      brandColor: true,
      approvedAt: true,
      _count: { select: { products: { where: { status: 'PUBLISHED', deletedAt: null } } } },
    },
  });
  // Public only when APPROVED and has ≥1 published product.
  if (!vendor || vendor._count.products === 0) notFound();

  const categorySlug = firstParam(sp.category);
  const size = firstParam(sp.size);
  const page = Math.max(1, Number(firstParam(sp.page)) || 1);
  const categoryIds = categorySlug ? (await categoryIdsForSlug(categorySlug))?.ids : undefined;

  const [result, cats, sizeOpts] = await Promise.all([
    getFeaturedProductIds(vendor.id).then((featuredIds) =>
      queryShopPage({ vendorId: vendor.id, categoryIds, size: size || undefined, featuredIds }, 'new', page),
    ),
    prisma.category.findMany({
      where: { active: true, products: { some: { vendorId: vendor.id, status: 'PUBLISHED', deletedAt: null } } },
      orderBy: { name: 'asc' },
      select: { name: true, slug: true },
    }),
    prisma.productVariant.groupBy({
      by: ['size'],
      where: { active: true, product: { vendorId: vendor.id, status: 'PUBLISHED', deletedAt: null } },
      orderBy: { size: 'asc' },
    }),
  ]);

  const base: Record<string, string> = {};
  if (categorySlug) base.category = categorySlug;
  if (size) base.size = size;
  const path = `/store/${slug}`;
  const brand = vendor.brandColor || '#d9b45b';
  const imgPath = (k: string | null) => (k && k.startsWith('/') ? k : k ? `/${k}` : null);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      {/* Store header — brand color used as a restrained accent only */}
      <div className="relative overflow-hidden rounded-card hairline bg-ink-900">
        {vendor.bannerKey ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imgPath(vendor.bannerKey) ?? ''} alt="" className="h-40 w-full object-cover opacity-50 sm:h-52" />
        ) : (
          <div className="h-28 w-full sm:h-36" style={{ background: `radial-gradient(120% 180% at 12% 0%, ${brand}26, transparent 55%)` }} />
        )}
        <div className="px-6 pb-6">
          <div className="-mt-8 flex items-end gap-4">
            {vendor.logoKey ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imgPath(vendor.logoKey) ?? ''} alt={`${vendor.storeName} logo`} className="size-16 rounded-full border-2 border-ink-900 bg-ink-800 object-cover" />
            ) : (
              <span className="flex size-16 items-center justify-center rounded-full border-2 border-ink-900 font-display text-2xl" style={{ backgroundColor: `${brand}22`, color: brand }}>
                {vendor.storeName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 pb-1">
              <h1 className="truncate font-display text-2xl tracking-tight">{vendor.storeName}</h1>
              <p className="text-xs text-muted">
                {vendor._count.products} live {vendor._count.products === 1 ? 'piece' : 'pieces'}
                {vendor.approvedAt && <> · verified since {vendor.approvedAt.getFullYear()}</>}
              </p>
            </div>
          </div>
          {vendor.description && <p className="mt-4 max-w-2xl whitespace-pre-line text-[13px] leading-relaxed text-muted">{vendor.description}</p>}
        </div>
      </div>

      {/* In-store filters */}
      <form method="get" action={path} className="mt-8 flex flex-wrap items-center gap-3">
        <Select name="category" defaultValue={categorySlug} aria-label="Filter store by category" className="!w-48 !py-2 text-[13px]">
          <option value="">All in store</option>
          {cats.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select name="size" defaultValue={size} aria-label="Filter store by size" className="!w-32 !py-2 text-[13px]">
          <option value="">Any size</option>
          {sizeOpts.map((s) => (
            <option key={s.size} value={s.size}>
              {s.size}
            </option>
          ))}
        </Select>
        <button type="submit" className="rounded-full hairline px-4 py-2 text-[13px] text-muted transition-colors hover:text-paper">
          Apply
        </button>
        {(categorySlug || size) && (
          <Link href={path} className="text-[13px] text-faint underline-offset-4 hover:text-paper hover:underline">
            Clear
          </Link>
        )}
        <span className="ml-auto text-xs text-faint">{result.total} items</span>
      </form>

      <div className="mt-8">
        {result.products.length === 0 ? (
          <EmptyState title="Nothing matches in this store" body="Try clearing the in-store filters." action={{ label: 'Browse the whole shop', href: '/shop' }} />
        ) : (
          <>
            <ProductGrid products={result.products} />
            {result.totalPages > 1 && (
              <nav className="mt-12 flex items-center justify-center gap-3" aria-label="Pagination">
                {result.page > 1 && (
                  <Link href={buildQuery(path, base, { page: String(result.page - 1) })} className="rounded-full px-3.5 py-1.5 text-[13px] text-muted hairline hover:text-paper">
                    Prev
                  </Link>
                )}
                <span className="text-xs text-faint">
                  page {result.page} / {result.totalPages}
                </span>
                {result.page < result.totalPages && (
                  <Link href={buildQuery(path, base, { page: String(result.page + 1) })} className="rounded-full px-3.5 py-1.5 text-[13px] text-muted hairline hover:text-paper">
                    Next
                  </Link>
                )}
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function StorePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="h-36 animate-pulse rounded-card bg-ink-900" />
          <div className="mt-8">
            <ProductGridSkeleton />
          </div>
        </div>
      }
    >
      <StoreInner params={params} searchParams={searchParams} />
    </Suspense>
  );
}
