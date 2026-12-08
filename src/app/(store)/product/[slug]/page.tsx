import Link from 'next/link';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { getSetting } from '@/lib/settings';
import { SETTINGS_KEYS, PRODUCT_STATUS, VENDOR_STATUS } from '@/lib/enums';
import { ProductGrid } from '@/app/(store)/_components/product-grid';
import { PRODUCT_CARD_SELECT, PUBLIC_PRODUCT_WHERE, toCard } from '@/lib/services/catalog';
import { ProductGallery } from '@/app/(store)/_components/product-gallery';
import { BuyPanel } from '@/app/(store)/_components/buy-panel';

async function loadProduct(slug: string) {
  return prisma.product.findFirst({
    where: { slug, status: PRODUCT_STATUS.PUBLISHED, deletedAt: null, vendor: { status: VENDOR_STATUS.APPROVED } },
    include: {
      images: { orderBy: { sortOrder: 'asc' }, select: { url: true, alt: true } },
      variants: { where: { active: true }, select: { id: true, size: true, color: true, stock: true, priceDeltaPaisa: true } },
      category: { select: { id: true, name: true, slug: true, parent: { select: { name: true, slug: true } } } },
      vendor: { select: { storeName: true, slug: true } },
    },
  });
}

async function policies() {
  const [text, days] = await Promise.all([
    getSetting<string>(SETTINGS_KEYS.RETURN_POLICY_TEXT),
    getSetting<number>(SETTINGS_KEYS.RETURN_POLICY_DAYS),
  ]);
  return { text, days };
}

async function related(productId: string, categoryId: string) {
  const rows = await prisma.product.findMany({
    where: { id: { not: productId }, categoryId, ...PUBLIC_PRODUCT_WHERE },
    select: PRODUCT_CARD_SELECT,
    orderBy: { publishedAt: 'desc' },
    take: 4,
  });
  return rows.map(toCard);
}

const accordionSummary =
  'flex cursor-pointer list-none items-center justify-between text-sm font-bold uppercase tracking-widest text-white';
const accordionIcon = 'text-lg leading-none text-white/40 transition-transform group-open:rotate-45';

async function PdpInner({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await loadProduct(slug);
  if (!product) notFound();
  const [pol, rel] = await Promise.all([policies(), related(product.id, product.categoryId)]);

  const variants = product.variants.map((v) => ({
    id: v.id,
    size: v.size,
    color: v.color,
    stock: v.stock,
    pricePaisa: product.basePricePaisa + v.priceDeltaPaisa,
  }));
  const sizes = product.sizesCsv.split(',').map((s) => s.trim()).filter(Boolean);
  const colors = product.colorsCsv.split(',').map((s) => s.trim()).filter(Boolean);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.description ?? undefined,
    image: product.images.map((i) => i.url),
    brand: { '@type': 'Brand', name: product.brandLabel ?? product.vendor.storeName },
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'USD',
      lowPrice: Math.min(...(variants.length ? variants.map((v) => v.pricePaisa) : [product.basePricePaisa])) / 100,
      highPrice: Math.max(...(variants.length ? variants.map((v) => v.pricePaisa) : [product.basePricePaisa])) / 100,
      availability: variants.some((v) => v.stock > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    },
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 md:px-8 md:py-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav className="mb-8 text-xs font-bold uppercase tracking-widest text-white/40" aria-label="Breadcrumb">
        <Link href="/shop" className="transition-colors hover:text-white">
          Shop
        </Link>
        {' / '}
        {product.category.parent && (
          <>
            <Link href={`/categories/${product.category.parent.slug}`} className="transition-colors hover:text-white">
              {product.category.parent.name}
            </Link>
            {' / '}
          </>
        )}
        <Link href={`/categories/${product.category.slug}`} className="transition-colors hover:text-white">
          {product.category.name}
        </Link>
        <span className="text-white/60"> / {product.title}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
        <ProductGallery images={product.images} title={product.title} />
        <BuyPanel
          product={{
            id: product.id,
            slug: product.slug,
            title: product.title,
            image: product.images[0]?.url ?? null,
            basePricePaisa: product.basePricePaisa,
            compareAtPaisa: product.compareAtPaisa,
            sizes,
            colors,
            variants,
            vendorName: product.vendor.storeName,
            vendorSlug: product.vendor.slug,
          }}
        />
      </div>

      {/* Details accordions — native <details>, no JS needed */}
      <div className="mt-16 max-w-3xl divide-y divide-white/10 border-y border-signal/20">
        <details className="group py-5" open>
          <summary className={accordionSummary}>
            Description
            <span className={accordionIcon}>+</span>
          </summary>
          <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-white/60">
            {product.description ?? 'The maker hasn’t added a full description yet — details usually land in the size chart photos.'}
          </div>
          {product.fabric && (
            <p className="mt-3 text-sm text-white/60">
              <span className="font-bold text-white">Fabric:</span> {product.fabric}
            </p>
          )}
          {product.brandLabel && (
            <p className="mt-1 text-sm text-white/60">
              <span className="font-bold text-white">Brand label:</span> {product.brandLabel}
            </p>
          )}
        </details>

        <details className="group py-5">
          <summary className={accordionSummary}>
            Delivery
            <span className={accordionIcon}>+</span>
          </summary>
          <p className="mt-3 text-sm leading-relaxed text-white/60">
            Packed and dispatched by <Link className="font-bold text-white transition-colors hover:text-white/70" href={`/store/${product.vendor.slug}`}>{product.vendor.storeName}</Link>, usually within 1–2 business
            days. Free US shipping on orders over $150 — standard delivery takes 5–7 business days, fully tracked door to door.
          </p>
        </details>

        <details className="group py-5">
          <summary className={accordionSummary}>
            Return policy{pol.days ? ` (${pol.days} days)` : ''}
            <span className={accordionIcon}>+</span>
          </summary>
          <p className="mt-3 text-sm leading-relaxed text-white/60">{pol.text ?? '30-day return policy — unused items in original condition can be returned for a full refund.'}</p>
          <p className="mt-2 text-sm text-white/60">
            Eligible orders can be raised from{' '}
            <Link href="/account/returns" className="font-bold text-white underline decoration-white/20 underline-offset-4 transition-colors hover:text-white/70">
              your returns page
            </Link>
            .
          </p>
        </details>

        <details className="group py-5">
          <summary className={accordionSummary}>
            About the store
            <span className={accordionIcon}>+</span>
          </summary>
          <p className="mt-3 text-sm leading-relaxed text-white/60">
            Sold and shipped by{' '}
            <Link href={`/store/${product.vendor.slug}`} className="font-bold text-white underline decoration-white/20 underline-offset-4 transition-colors hover:text-white/70">
              {product.vendor.storeName}
            </Link>{' '}
            — a verified vendor on the platform. Payments are held by the marketplace and released to the maker after delivery.
          </p>
        </details>
      </div>

      {rel.length > 0 && (
        <section className="mt-24">
          <div className="mb-10 flex flex-col gap-4">
            <p className="text-xs font-bold uppercase tracking-[0.4em] text-white/60">Keep Browsing</p>
            <h2 className="font-display text-3xl uppercase tracking-tighter text-white md:text-4xl">You Might Also Like</h2>
            <div className="h-1 w-12 bg-white" />
          </div>
          <ProductGrid products={rel} />
        </section>
      )}
    </div>
  );
}

function PdpSkeleton() {
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-6 py-16 md:px-8 md:py-24 lg:grid-cols-2">
      <div className="aspect-[4/5] animate-pulse rounded-none bg-white/[0.04]" />
      <div className="space-y-4">
        <div className="h-4 w-24 animate-pulse rounded-none bg-white/10" />
        <div className="h-10 w-3/4 animate-pulse rounded-none bg-white/10" />
        <div className="h-6 w-32 animate-pulse rounded-none bg-white/10" />
        <div className="h-14 w-full animate-pulse rounded-none bg-white/10" />
      </div>
    </div>
  );
}

export default function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<PdpSkeleton />}>
      <PdpInner params={params} />
    </Suspense>
  );
}
