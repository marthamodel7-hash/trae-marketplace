import Link from 'next/link';
import { Eye } from 'lucide-react';
import clsx from 'clsx';
import type { Product } from '@prisma/client';
import { formatUSD, discountPercent } from '@/lib/money';
import { WishlistButton } from './wishlist-button';

export type ProductCardData = Pick<Product, 'id' | 'slug' | 'title' | 'basePricePaisa' | 'compareAtPaisa'> & {
  image?: string | null;
  vendorName: string;
  vendorSlug: string;
  inStock?: boolean;
  matchPercent?: number | null; // reserved for future "style match" feature
};

const PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="100%" height="100%" fill="#0a0a0a"/><text x="50%" y="50%" fill="#2e2e2e" font-family="sans-serif" font-size="16" text-anchor="middle">No image</text></svg>`,
);

/** Diesel Dolls card — square image, hairline border, hover overlay actions. */
export function ProductCard({ product }: { product: ProductCardData }) {
  const off = discountPercent(product.basePricePaisa, product.compareAtPaisa);
  return (
    <div data-testid="product-card" className="group relative flex min-w-0 flex-col border border-signal/15 bg-white/[0.02] p-4 transition-all hover:bg-signal/[0.06]">
      <div className="relative mb-6 aspect-square overflow-hidden">
        <Link href={`/product/${product.slug}`} aria-label={`View ${product.title}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={product.image || PLACEHOLDER}
            alt={product.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
          />
        </Link>
        {/* Hover-only action layer. The scrim itself is permanently pointer-transparent:
            clicks and taps always reach the product link underneath, and only the
            buttons inside it are interactive. Without this the invisible scrim
            swallowed taps on touch devices. */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-4 bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
          <Link
            href={`/product/${product.slug}`}
            aria-label={`View ${product.title}`}
            className="pointer-events-auto flex size-11 items-center justify-center rounded-none bg-signal text-white transition-colors hover:bg-brand-bright focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal/80"
          >
            <Eye className="size-5" />
          </Link>
          <span className="pointer-events-auto">
            <WishlistButton productId={product.id} title={product.title} overlay />
          </span>
        </div>
        {product.inStock === false && (
          <div data-testid="sold-out-badge" className="absolute left-2 top-2 bg-signal px-2 py-1 text-xs font-bold uppercase tracking-wider text-white">
            Sold out
          </div>
        )}
        {off !== null && product.inStock !== false && (
          <div className="absolute left-2 top-2 bg-signal px-2 py-1 text-xs font-bold uppercase tracking-wider text-white">
            −{off}%
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="truncate text-xs font-bold uppercase tracking-widest text-white/60">{product.vendorName}</span>
        <h3 className="line-clamp-2 font-display text-lg tracking-tight text-white transition-colors group-hover:text-white/80">
          <Link href={`/product/${product.slug}`} className="break-words">{product.title}</Link>
        </h3>
        <div className="mt-2 flex items-center justify-between">
          <span className="font-bold text-white tabular-nums">
            {formatUSD(product.basePricePaisa)}
            {off !== null && product.compareAtPaisa && (
              <span className="ml-2 text-xs font-normal text-white/65 line-through">{formatUSD(product.compareAtPaisa)}</span>
            )}
          </span>
          <Link
            href={`/product/${product.slug}`}
            className="text-xs font-bold uppercase tracking-widest text-white/60 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal/80"
          >
            View
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="border border-signal/15 bg-white/[0.02] p-4">
      <div className="mb-6 aspect-square animate-pulse bg-white/5" />
      <div className="space-y-2">
        <div className="h-3 w-1/2 animate-pulse bg-white/10" />
        <div className="h-4 w-3/4 animate-pulse bg-white/10" />
        <div className="h-3 w-1/3 animate-pulse bg-white/10" />
      </div>
    </div>
  );
}

export { clsx };
