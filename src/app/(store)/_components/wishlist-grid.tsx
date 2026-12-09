'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { ProductCard, type ProductCardData } from '@/components/storefront/product-card';
import { toast } from '@/components/ui/overlay';

export function WishlistGrid({ initial }: { initial: ProductCardData[] }) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  const remove = async (productId: string) => {
    setBusy(productId);
    const res = await fetch(`/api/account/wishlist?productId=${productId}`, { method: 'DELETE' });
    setBusy(null);
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      toast('error', data.error ?? 'Could not remove the item.');
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== productId));
    toast('success', 'Removed from wishlist.');
  };

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((product) => (
        <div key={product.id} className="relative">
          <ProductCard product={product} />
          <button
            type="button"
            onClick={() => void remove(product.id)}
            disabled={busy === product.id}
            aria-label={`Remove ${product.title} from wishlist`}
            className="glass absolute -top-2 left-3 z-10 rounded-none p-1.5 text-white/60 transition-colors hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal/80 disabled:opacity-40"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
