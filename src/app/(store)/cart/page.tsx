'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useCart, cartSubtotalPaisa } from '@/stores/cart';
import { syncCartFromServer, toCartLine } from '@/app/(store)/_components/cart-client';
import { Button, EmptyState, Skeleton } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';
import { formatUSD } from '@/lib/money';

type SyncPayload = { lines: Parameters<typeof toCartLine>[0][] };

export default function CartPage() {
  const lines = useCart((s) => s.lines);
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Server Cart is the source of truth — sync on load (guest token or session).
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch('/api/cart', { cache: 'no-store' });
        if (res.ok && alive) {
          const data = (await res.json()) as SyncPayload;
          useCart.setState({ lines: data.lines.map(toCartLine) });
        }
      } finally {
        if (alive) setMounted(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof lines>();
    for (const l of lines) {
      map.set(l.vendorSlug, [...(map.get(l.vendorSlug) ?? []), l]);
    }
    return [...map.entries()];
  }, [lines]);

  const subtotal = cartSubtotalPaisa(lines);

  const setQty = async (variantId: string, qty: number) => {
    const line = lines.find((l) => l.variantId === variantId);
    if (!line) return;
    const capped = Math.max(1, Math.min(qty, line.stock));
    useCart.getState().setQuantity(variantId, capped);
    setBusy(variantId);
    try {
      const res = await fetch('/api/cart', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ variantId, quantity: capped }),
      });
      const data = (await res.json()) as SyncPayload & { error?: string };
      if (!res.ok) toast('error', data.error ?? 'Could not update quantity.');
      useCart.setState({ lines: data.lines.map(toCartLine) });
    } catch {
      toast('error', 'Network error updating quantity.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (variantId: string) => {
    useCart.getState().remove(variantId);
    setBusy(variantId);
    try {
      const res = await fetch(`/api/cart?variantId=${encodeURIComponent(variantId)}`, { method: 'DELETE' });
      const data = (await res.json()) as SyncPayload;
      if (Array.isArray(data.lines)) useCart.setState({ lines: data.lines.map(toCartLine) });
    } catch {
      /* optimistic removal stands; next sync will reconcile */
    } finally {
      setBusy(null);
    }
  };

  if (!mounted) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-16 md:px-8 md:py-24">
        <Skeleton className="h-10 w-44" />
        <div className="mt-10 space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-16 md:px-8 md:py-24">
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-4xl uppercase tracking-tighter text-white md:text-6xl">Your Gear</h1>
        <div className="h-1 w-20 bg-white" />
        <p className="text-sm text-white/60">Items ship separately from each vendor’s studio.</p>
      </div>

      {lines.length === 0 ? (
        <div className="mt-12">
          <div data-testid="cart-empty"><EmptyState title="Your cart is empty" body="Find something worth wearing." action={{ label: 'Start shopping', href: '/shop' }} /></div>
        </div>
      ) : (
        <div className="mt-12 grid gap-10 lg:grid-cols-[1fr_340px]">
          <div className="space-y-10">
            {grouped.map(([vendorSlug, vlines]) => (
              <section key={vendorSlug}>
                <p className="mb-4 text-xs font-bold uppercase tracking-widest text-white/65">
                  <Link href={`/store/${vendorSlug}`} className="transition-colors hover:text-white">
                    {vlines[0].vendorName}
                  </Link>
                </p>
                <div className="divide-y divide-white/10">
                  {vlines.map((l) => (
                    <div key={l.variantId} data-testid="cart-line" className="flex gap-4 py-5">
                      <Link href={`/product/${l.slug}`} className="block shrink-0 overflow-hidden rounded-none border border-signal/20 bg-black">
                        {l.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={l.image} alt={l.title} className="h-24 w-20 object-cover sm:h-28 sm:w-[88px]" />
                        ) : (
                          <div className="flex h-24 w-20 items-center justify-center text-[10px] text-white/60 sm:h-28 sm:w-[88px]">No img</div>
                        )}
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link href={`/product/${l.slug}`} className="line-clamp-2 break-words text-sm font-bold text-white transition-colors hover:text-white/70">
                          {l.title}
                        </Link>
                        <p className="mt-1 text-xs text-white/60">
                          {l.color} / {l.size} · {formatUSD(l.unitPricePaisa)} each
                        </p>
                        {l.stock <= 5 && l.stock > 0 && <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-warning">Only {l.stock} left</p>}
                        {l.stock === 0 && <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-danger">Out of stock — remove to check out</p>}
                        <div className="mt-3 flex items-center gap-3">
                          <div className="flex items-center rounded-none border border-signal/20">
                            <button type="button" aria-label="Decrease quantity" disabled={l.quantity <= 1 || busy === l.variantId} onClick={() => void setQty(l.variantId, l.quantity - 1)} className="flex size-11 items-center justify-center text-white/60 transition-colors hover:text-white disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal/80">
                              <Minus className="size-3" />
                            </button>
                            <span className="w-7 text-center text-[13px] tabular-nums text-white">{l.quantity}</span>
                            <button type="button" aria-label="Increase quantity" disabled={l.quantity >= l.stock || busy === l.variantId} onClick={() => void setQty(l.variantId, l.quantity + 1)} className="flex size-11 items-center justify-center text-white/60 transition-colors hover:text-white disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal/80">
                              <Plus className="size-3" />
                            </button>
                          </div>
                          <button type="button" onClick={() => void remove(l.variantId)} disabled={busy === l.variantId} className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-white/65 transition-colors hover:text-danger disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal/80">
                            <Trash2 className="size-3.5" />
                            Remove
                          </button>
                        </div>
                      </div>
                      <p className="shrink-0 self-start pt-0.5 text-sm font-bold tabular-nums text-white">{formatUSD(l.unitPricePaisa * l.quantity)}</p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <aside className="h-fit border border-signal/20 bg-white/[0.02] p-6 lg:sticky lg:top-28">
            <p className="text-xs font-bold uppercase tracking-widest text-white/60">Summary</p>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-sm text-white/60">Subtotal</span>
              <span className="font-display text-2xl tabular-nums text-white">{formatUSD(subtotal)}</span>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-white/65">
              Shipping is calculated by ZIP code at checkout — {grouped.length} {grouped.length === 1 ? 'shipment' : 'shipments'} in this cart. Free US shipping over $150.
            </p>
            <Link href="/checkout" className="mt-6 block">
              <Button size="lg" className="w-full" disabled={lines.some((l) => l.stock < 1)}>
                <ShoppingBag className="size-4" />
                Checkout
              </Button>
            </Link>
            {lines.some((l) => l.stock < 1) && <p className="mt-2 text-center text-[11px] font-bold uppercase tracking-widest text-danger">Remove out-of-stock items to continue.</p>}
            <Link href="/shop" className="mt-4 block text-center text-xs font-bold uppercase tracking-widest text-white/60 transition-colors hover:text-white">
              Continue shopping
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
