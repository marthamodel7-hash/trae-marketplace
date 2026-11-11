import { ProductCard, type ProductCardData } from '@/components/storefront/product-card';

/** Shared storefront product grid (4:5 cards, responsive). */
export function ProductGrid({ products, dense }: { products: ProductCardData[]; dense?: boolean }) {
  return (
    <div className={dense ? 'grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-6' : 'grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-4'}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-4" aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i}>
          <div className="aspect-[4/5] animate-pulse rounded-card bg-ink-800" />
          <div className="mt-3 h-3 w-3/4 animate-pulse rounded bg-ink-800" />
        </div>
      ))}
    </div>
  );
}
