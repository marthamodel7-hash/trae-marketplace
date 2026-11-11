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
      priceCurrency: 'PKR',
      lowPrice: Math.min(...(variants.length ? variants.map((v) => v.pricePaisa) : [product.basePricePaisa])) / 100,
      highPrice: Math.max(...(variants.length ? variants.map((v) => v.pricePaisa) : [product.basePricePaisa])) / 100,
      availability: variants.some((v) => v.stock > 0) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    },
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav className="mb-6 text-xs text-faint" aria-label="Breadcrumb">
        <Link href="/shop" className="hover:text-paper">
          Shop
        </Link>
        {' / '}
        {product.category.parent && (
          <>
            <Link href={`/categories/${product.category.parent.slug}`} className="hover:text-paper">
              {product.category.parent.name}
            </Link>
            {' / '}
          </>
        )}
        <Link href={`/categories/${product.category.slug}`} className="hover:text-paper">
          {product.category.name}
        </Link>
        <span className="text-muted"> / {product.title}</span>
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
      <div className="mt-14 max-w-3xl divide-y divide-[rgba(255,255,255,0.09)] border-y border-hairline">
        <details className="group py-4" open>
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-paper">
            Description
            <span className="text-faint group-open:rotate-45 transition-transform text-lg leading-none">+</span>
          </summary>
          <div className="mt-3 whitespace-pre-line text-[13px] leading-relaxed text-muted">
            {product.description ?? 'The maker hasn’t added a full description yet — details usually land in the size chart photos.'}
          </div>
          {product.fabric && (
            <p className="mt-3 text-[13px] text-muted">
              <span className="text-paper">Fabric:</span> {product.fabric}
            </p>
          )}
          {product.brandLabel && (
            <p className="mt-1 text-[13px] text-muted">
              <span className="text-paper">Brand label:</span> {product.brandLabel}
            </p>
          )}
        </details>

        <details className="group py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-paper">
            Delivery
            <span className="text-faint group-open:rotate-45 transition-transform text-lg leading-none">+</span>
          </summary>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Packed and dispatched by <Link className="text-paper hover:text-signal" href={`/store/${product.vendor.slug}`}>{product.vendor.storeName}</Link>, usually within 2–4 working
            days. Courier rates are calculated per city at checkout — free over the platform threshold. Every parcel gets a trackable AWB.
          </p>
        </details>

        <details className="group py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-paper">
            Return policy{pol.days ? ` (${pol.days} days)` : ''}
            <span className="text-faint group-open:rotate-45 transition-transform text-lg leading-none">+</span>
          </summary>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">{pol.text}</p>
          <p className="mt-2 text-[13px] text-muted">
            Eligible orders can be raised from{' '}
            <Link href="/account/returns" className="text-paper underline decoration-hairline underline-offset-4 hover:text-signal">
              your returns page
            </Link>
            .
          </p>
        </details>

        <details className="group py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-paper">
            About the store
            <span className="text-faint group-open:rotate-45 transition-transform text-lg leading-none">+</span>
          </summary>
          <p className="mt-3 text-[13px] leading-relaxed text-muted">
            Sold and shipped by{' '}
            <Link href={`/store/${product.vendor.slug}`} className="text-paper underline decoration-hairline underline-offset-4 hover:text-signal">
              {product.vendor.storeName}
            </Link>{' '}
            — a verified vendor on the platform. Payments are held by the marketplace and released to the maker after delivery.
          </p>
        </details>
      </div>

      {rel.length > 0 && (
        <section className="mt-20">
          <h2 className="mb-8 font-display text-2xl tracking-tight">You might also like</h2>
          <ProductGrid products={rel} />
        </section>
      )}
    </div>
  );
}

function PdpSkeleton() {
  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 py-8 sm:px-6 lg:grid-cols-2">
      <div className="aspect-[4/5] animate-pulse rounded-card bg-ink-900" />
      <div className="space-y-4">
        <div className="h-4 w-24 animate-pulse rounded bg-ink-800" />
        <div className="h-8 w-3/4 animate-pulse rounded bg-ink-800" />
        <div className="h-5 w-32 animate-pulse rounded bg-ink-800" />
        <div className="h-10 w-full animate-pulse rounded-full bg-ink-800" />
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
