import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowRight } from 'lucide-react';
import { prisma } from '@/lib/db';
import { PRODUCT_STATUS, VENDOR_STATUS, PAYMENT_STATUS } from '@/lib/enums';
import { Button } from '@/components/ui/primitives';
import { ProductCard, ProductCardSkeleton } from '@/components/storefront/product-card';
import { ProductGrid, ProductGridSkeleton } from '@/app/(store)/_components/product-grid';
import { PUBLIC_PRODUCT_WHERE, PRODUCT_CARD_SELECT, toCard } from '@/lib/services/catalog';

/* ---------- home queries ---------- */

async function featuredCategories() {
  const cats = await prisma.category.findMany({
    where: { parentId: null, active: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    take: 6,
    select: {
      id: true,
      name: true,
      slug: true,
      imageUrl: true,
      _count: { select: { products: { where: PUBLIC_PRODUCT_WHERE } } },
    },
  });
  return cats.filter((c) => c._count.products > 0).map((c) => ({ name: c.name, slug: c.slug, imageUrl: c.imageUrl, count: c._count.products }));
}

async function newArrivals() {
  const rows = await prisma.product.findMany({
    where: PUBLIC_PRODUCT_WHERE,
    select: PRODUCT_CARD_SELECT,
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: 8,
  });
  return rows.map(toCard);
}

async function bestSellers() {
  const paid = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: { order: { paymentStatus: { in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.COLLECTED] } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: 8,
  });
  if (paid.length === 0) return [];
  const rows = await prisma.product.findMany({
    where: { id: { in: paid.map((p) => p.productId) }, ...PUBLIC_PRODUCT_WHERE },
    select: PRODUCT_CARD_SELECT,
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return paid.map((p) => byId.get(p.productId)).filter((r): r is NonNullable<typeof r> => !!r).map(toCard);
}

async function featuredBrands() {
  const vendors = await prisma.vendorProfile.findMany({
    where: { status: VENDOR_STATUS.APPROVED, products: { some: { status: PRODUCT_STATUS.PUBLISHED, deletedAt: null } } },
    orderBy: { approvedAt: 'desc' },
    take: 6,
    select: {
      slug: true,
      storeName: true,
      brandColor: true,
      _count: { select: { products: { where: PUBLIC_PRODUCT_WHERE } } },
    },
  });
  return vendors.map((v) => ({ slug: v.slug, storeName: v.storeName, brandColor: v.brandColor, count: v._count.products }));
}

/* ---------- sections ---------- */

function SectionHead({ title, href, cta = 'View all' }: { title: string; href?: string; cta?: string }) {
  return (
    <div className="mb-8 flex items-end justify-between gap-4">
      <h2 className="font-display text-2xl tracking-tight text-paper sm:text-[28px]">{title}</h2>
      {href && (
        <Link href={href} className="group inline-flex items-center gap-1.5 pb-1 text-[13px] text-muted transition-colors hover:text-signal">
          {cta}
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}

async function CategoriesSection() {
  const cats = await featuredCategories();
  if (cats.length === 0) return null;
  return (
    <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
      <SectionHead title="Shop by category" href="/categories" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {cats.map((c) => (
          <Link
            key={c.slug}
            href={`/categories/${c.slug}`}
            className="group relative overflow-hidden rounded-card hairline bg-ink-900 transition-colors hover:border-signal/30"
          >
            {c.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.imageUrl} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover opacity-80 transition group-hover:scale-[1.03] group-hover:opacity-100" />
            ) : (
              <div className="flex aspect-[4/5] items-center justify-center bg-[radial-gradient(circle_at_30%_20%,rgba(217,180,91,0.08),transparent_60%)]">
                <span className="font-display text-3xl text-ink-600 transition-colors group-hover:text-signal/60">{c.name.slice(0, 1)}</span>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink-950/95 to-transparent p-3 pt-8">
              <p className="text-[13px] font-medium text-paper">{c.name}</p>
              <p className="text-[11px] text-muted">{c.count} {c.count === 1 ? 'piece' : 'pieces'}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

async function ArrivalsSection() {
  const products = await newArrivals();
  if (products.length === 0) return null;
  return (
    <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
      <SectionHead title="New arrivals" href="/shop?sort=new" cta="All new drops" />
      <ProductGrid products={products} />
    </section>
  );
}

async function BestSellersSection() {
  const products = await bestSellers();
  if (products.length === 0) return null;
  return (
    <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
      <SectionHead title="Best sellers" href="/shop?sort=popular" cta="Most purchased" />
      <ProductGrid products={products} />
    </section>
  );
}

async function BrandsSection() {
  const brands = await featuredBrands();
  if (brands.length === 0) return null;
  return (
    <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
      <SectionHead title="Featured brands" href="/shop" cta="Browse everything" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {brands.map((b) => (
          <Link
            key={b.slug}
            href={`/store/${b.slug}`}
            className="group flex items-center gap-4 rounded-card hairline bg-ink-900/60 p-5 transition-colors hover:bg-ink-800/70"
          >
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-full font-display text-lg"
              style={{ backgroundColor: `${b.brandColor ?? '#d9b45b'}22`, color: b.brandColor ?? '#d9b45b' }}
            >
              {b.storeName.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-paper group-hover:text-signal">{b.storeName}</span>
              <span className="block text-xs text-muted">{b.count} products live</span>
            </span>
            <ArrowRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-paper" />
          </Link>
        ))}
      </div>
    </section>
  );
}

/* ---------- hero (type-driven, CSS/SVG only) ---------- */

function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-hairline">
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.35]" aria-hidden>
        <defs>
          <pattern id="hairline-grid" width="72" height="72" patternUnits="userSpaceOnUse">
            <path d="M 72 0 L 0 0 0 72" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#hairline-grid)" />
        <line x1="0" y1="100%" x2="100%" y2="0" stroke="rgba(217,180,91,0.08)" strokeWidth="1" />
      </svg>
      <div className="mx-auto flex max-w-7xl flex-col items-start gap-8 px-4 py-24 sm:px-6 sm:py-32 lg:py-40">
        <p className="animate-fade-up text-[11px] font-medium uppercase tracking-[0.3em] text-signal">American Streetwear Marketplace</p>
        <h1 className="animate-fade-up font-display text-5xl font-semibold leading-[0.95] tracking-tighter text-balance-tight text-paper sm:text-7xl lg:text-8xl">
          Streetwear from
          <br />
          the labels you
          <br />
          <span className="text-muted">should know.</span>
        </h1>
        <p className="max-w-md animate-fade-up text-sm leading-relaxed text-muted sm:text-[15px]">
          Oversized tees, heavyweight hoodies, cargos and stitch — curated from independent American labels, shipped to your door. Pay by
          COD, bank transfer or card.
        </p>
        <div className="animate-fade-up flex flex-wrap items-center gap-3">
          <Link href="/shop">
            <Button size="lg">
              Shop the drop
              <ArrowRight className="size-4" />
            </Button>
          </Link>
          <Link href="/categories">
            <Button size="lg" variant="secondary">
              Browse categories
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <Suspense fallback={null}>
        <CategoriesSection />
      </Suspense>
      <Suspense
        fallback={
          <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
            <SectionHead title="New arrivals" />
            <ProductGridSkeleton />
          </section>
        }
      >
        <ArrivalsSection />
      </Suspense>
      <Suspense
        fallback={
          <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          </section>
        }
      >
        <BestSellersSection />
      </Suspense>
      <Suspense fallback={null}>
        <BrandsSection />
      </Suspense>
    </>
  );
}
