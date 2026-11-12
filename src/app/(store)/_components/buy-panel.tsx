'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { Check, Heart, Minus, Plus, ShoppingBag } from 'lucide-react';
import { useCart } from '@/stores/cart';
import { toCartLine } from '@/app/(store)/_components/cart-client';
import { Button } from '@/components/ui/primitives';
import { Price } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';
import { formatUSD } from '@/lib/money';

export type BuyVariant = { id: string; size: string; color: string; stock: number; pricePaisa: number };
export type BuyProduct = {
  id: string;
  slug: string;
  title: string;
  image: string | null;
  basePricePaisa: number;
  compareAtPaisa: number | null;
  sizes: string[];
  colors: string[];
  variants: BuyVariant[];
  vendorName: string;
  vendorSlug: string;
};

type SyncPayload = { lines: Parameters<typeof toCartLine>[0][] };

/**
 * Variant matrix picker + stock-aware add-to-cart. Writes a snapshot line into
 * the persisted client store, then adopts the authoritative server cart from
 * the /api/cart response (server prices always win).
 */
export function BuyPanel({ product }: { product: BuyProduct }) {
  const firstInStock = useMemo(() => {
    const v = product.variants.find((x) => x.stock > 0);
    return v ?? null;
  }, [product.variants]);

  const [size, setSize] = useState<string | null>(firstInStock?.size ?? product.sizes[0] ?? null);
  const [color, setColor] = useState<string | null>(firstInStock?.color ?? product.colors[0] ?? null);
  const [qty, setQty] = useState(1);
  const [saving, setSaving] = useState(false);
  const [wished, setWished] = useState<boolean | null>(null);

  const variantKey = (s: string, c: string) => product.variants.find((v) => v.size === s && v.color === c) ?? null;
  const selected = size && color ? variantKey(size, color) : null;
  const maxQty = selected ? Math.max(selected.stock, 0) : 0;
  const price = selected?.pricePaisa ?? product.basePricePaisa;
  const compareAt = selected ? (selected.pricePaisa === product.basePricePaisa ? product.compareAtPaisa : null) : product.compareAtPaisa;

  const sizeHasStock = (s: string) => product.variants.some((v) => v.size === s && v.stock > 0 && (!color || v.color === color));
  const colorHasStock = (c: string) => product.variants.some((v) => v.color === c && v.stock > 0 && (!size || v.size === size));

  const addToCart = async () => {
    if (!selected || selected.stock < 1) return;
    setSaving(true);
    const quantity = Math.min(qty, selected.stock);
    // Optimistic write (snapshot fields) — server response below overwrites it.
    useCart.getState().add({
      variantId: selected.id,
      productId: product.id,
      slug: product.slug,
      title: product.title,
      vendorName: product.vendorName,
      vendorSlug: product.vendorSlug,
      image: product.image ?? undefined,
      size: selected.size,
      color: selected.color,
      unitPricePaisa: selected.pricePaisa,
      quantity,
      stock: selected.stock,
    });
    try {
      const res = await fetch('/api/cart', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ variantId: selected.id, quantity }),
      });
      if (res.ok) {
        const data = (await res.json()) as SyncPayload;
        useCart.setState({ lines: data.lines.map(toCartLine) });
        toast('success', `Added ${product.title} (${selected.color} / ${selected.size})`);
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        toast('error', data.error ?? 'Could not add to cart — please try again.');
        // Roll the optimistic line back to the server truth.
        try {
          const fresh = await fetch('/api/cart', { cache: 'no-store' });
          if (fresh.ok) {
            const d = (await fresh.json()) as SyncPayload;
            useCart.setState({ lines: d.lines.map(toCartLine) });
          }
        } catch {
          /* keep optimistic state if the re-sync also failed */
        }
      }
    } catch {
      toast('error', 'Network error — the item may not have been added.');
    } finally {
      setSaving(false);
    }
  };

  const toggleWishlist = async () => {
    try {
      const res = await fetch('/api/account/wishlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productId: product.id }),
      });
      if (res.status === 401) {
        toast('info', 'Sign in to save items to your wishlist.');
        return;
      }
      const data = (await res.json()) as { saved: boolean };
      setWished(data.saved);
      toast('success', data.saved ? 'Saved to wishlist' : 'Removed from wishlist');
    } catch {
      toast('error', 'Could not reach the wishlist service.');
    }
  };

  const soldOut = product.variants.every((v) => v.stock === 0);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[13px] text-muted">
          <Link href={`/store/${product.vendorSlug}`} className="hover:text-signal">
            {product.vendorName}
          </Link>
        </p>
        <h1 className="mt-1 font-display text-2xl tracking-tight text-paper sm:text-3xl">{product.title}</h1>
        <div className="mt-3">
          <Price paisa={price} compareAtPaisa={compareAt} size="lg" />
        </div>
      </div>

      {product.colors.length > 0 && (
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
            Colour{color && ` — ${color}`}
          </p>
          <div className="flex flex-wrap gap-2">
            {product.colors.map((c) => {
              const ok = colorHasStock(c);
              return (
                <button
                  key={c}
                  type="button"
                  disabled={!ok && c !== color}
                  onClick={() => {
                    setColor(c);
                    setQty(1);
                  }}
                  className={clsx(
                    'rounded-full px-3.5 py-1.5 text-[13px] transition-colors',
                    color === c ? 'bg-paper text-ink-950' : 'hairline text-muted hover:text-paper',
                    !ok && c !== color && 'cursor-not-allowed line-through opacity-40 hover:text-muted',
                  )}
                >
                  {c}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {product.sizes.length > 0 && (
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">Size{size && ` — ${size}`}</p>
          <div className="flex flex-wrap gap-2">
            {product.sizes.map((s) => {
              const exists = product.variants.some((v) => v.size === s && (!color || v.color === color));
              const ok = exists && sizeHasStock(s);
              return (
                <button
                  key={s}
                  type="button"
                  disabled={!ok && s !== size}
                  onClick={() => {
                    setSize(s);
                    setQty(1);
                  }}
                  className={clsx(
                    'min-w-11 rounded-full px-3.5 py-1.5 text-[13px] tabular-nums transition-colors',
                    size === s ? 'bg-paper text-ink-950' : 'hairline text-muted hover:text-paper',
                    !ok && s !== size && 'cursor-not-allowed line-through opacity-40 hover:text-muted',
                  )}
                  title={!exists ? 'Combination not offered' : ok ? undefined : 'Sold out'}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!soldOut && selected && selected.stock > 0 && (
        <div className="flex items-center gap-4">
          <div className="flex items-center rounded-full hairline">
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity" className="p-2.5 text-muted hover:text-paper disabled:opacity-30">
              <Minus className="size-3.5" />
            </button>
            <span className="w-8 text-center text-sm tabular-nums">{qty}</span>
            <button type="button" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} disabled={qty >= maxQty} aria-label="Increase quantity" className="p-2.5 text-muted hover:text-paper disabled:opacity-30">
              <Plus className="size-3.5" />
            </button>
          </div>
          {selected.stock <= 5 && (
            <span className="text-xs text-warning">
              Only {selected.stock} left in {selected.color} / {selected.size}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        <Button size="lg" onClick={() => void addToCart()} loading={saving} disabled={soldOut || !selected || selected.stock < 1} className="flex-1">
          {soldOut ? 'Sold out' : !selected || selected.stock < 1 ? 'Unavailable in this pick' : (
            <>
              <ShoppingBag className="size-4" />
              Add to cart — {formatUSD(price * Math.min(qty, Math.max(maxQty, 1)))}
            </>
          )}
        </Button>
        <button
          type="button"
          onClick={() => void toggleWishlist()}
          aria-label="Save to wishlist"
          className={clsx('glass rounded-full p-3.5 transition-colors', wished ? 'text-signal' : 'text-muted hover:text-paper')}
        >
          {wished ? <Check className="size-5" /> : <Heart className="size-5" />}
        </button>
      </div>

      {size && color && !selected && (
        <p className="text-xs text-faint">{product.title} isn’t offered in this colour/size combination — pick another.</p>
      )}
    </div>
  );
}
