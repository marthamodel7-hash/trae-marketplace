import { ProductCard, type ProductCardData } from '@/components/storefront/product-card';

/** Shared storefront product grid (square cards, responsive). */
export function ProductGrid({ products, dense }: { products: ProductCardData[]; dense?: boolean }) {
  return (
    <div
      className={
        dense
          ? 'grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-6 lg:gap-8'
          : 'grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 lg:gap-8'
      }
    >
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 lg:gap-8" aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="border border-signal/15 bg-white/[0.02] p-4">
          <div className="mb-6 aspect-square animate-pulse bg-white/5" />
          <div className="space-y-2">
            <div className="h-3 w-1/2 animate-pulse bg-white/10" />
            <div className="h-4 w-3/4 animate-pulse bg-white/10" />
          </div>
        </div>
      ))}
    </div>
  );
}
