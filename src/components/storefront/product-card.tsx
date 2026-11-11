import Link from 'next/link';
import clsx from 'clsx';
import { Heart } from 'lucide-react';
import type { Product } from '@prisma/client';
import { formatPKR, discountPercent } from '@/lib/money';

export type ProductCardData = Pick<Product, 'id' | 'slug' | 'title' | 'basePricePaisa' | 'compareAtPaisa'> & {
  image?: string | null;
  vendorName: string;
  vendorSlug: string;
  inStock?: boolean;
  matchPercent?: number | null; // reserved for future "style match" feature
};

const PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750"><rect width="100%" height="100%" fill="#141418"/><text x="50%" y="50%" fill="#3a3a45" font-family="sans-serif" font-size="16" text-anchor="middle">No image</text></svg>`,
);

/** Consistent 4:5 proportions; glass only on the hover overlay action. */
export function ProductCard({ product }: { product: ProductCardData }) {
  const off = discountPercent(product.basePricePaisa, product.compareAtPaisa);
  return (
    <div className="group relative">
      <Link href={`/product/${product.slug}`} className="block">
        <div className="relative overflow-hidden rounded-card hairline bg-ink-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={product.image || PLACEHOLDER}
            alt={product.title}
            loading="lazy"
            className="aspect-[4/5] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
          {off !== null && (
            <span className="absolute left-3 top-3 rounded-full bg-ink-950/70 px-2 py-0.5 text-[11px] font-medium text-signal backdrop-blur-md">
              −{off}%
            </span>
          )}
          {product.inStock === false && (
            <span className="absolute right-3 top-3 rounded-full bg-ink-950/70 px-2 py-0.5 text-[11px] text-muted backdrop-blur-md">
              Sold out
            </span>
          )}
          <button
            type="button"
            aria-label={`Add ${product.title} to wishlist`}
            className="glass absolute bottom-3 right-3 rounded-full p-2 text-muted opacity-0 transition-opacity duration-200 hover:text-paper group-hover:opacity-100"
            onClick={(e) => e.preventDefault()}
          >
            <Heart className="size-4" />
          </button>
        </div>
        <div className="mt-3 space-y-0.5 px-0.5">
          <p className="truncate text-[13px] text-paper">{product.title}</p>
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-muted">{product.vendorName}</span>
            <span className="text-[13px] tabular-nums text-paper">{formatPKR(product.basePricePaisa)}</span>
          </div>
        </div>
      </Link>
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div>
      <div className="aspect-[4/5] animate-pulse rounded-card bg-ink-800" />
      <div className="mt-3 space-y-2">
        <div className="h-3 w-3/4 animate-pulse rounded bg-ink-800" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-ink-800" />
      </div>
    </div>
  );
}

export { clsx };
