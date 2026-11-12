'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import clsx from 'clsx';
import { useCart } from '@/stores/cart';
import { formatUSDShort } from '@/lib/money';

export type HeaderCategory = { name: string; slug: string; children: { name: string; slug: string }[] };
export type HeaderUser = { name: string; role: string } | null;

type SearchHit = { slug: string; title: string; basePricePaisa: number; image: string | null };

const PLACEHOLDER_IMG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100"><rect width="100%" height="100%" fill="#141418"/></svg>',
  );

export function StorefrontHeader({ categories, user }: { categories: HeaderCategory[]; user: HeaderUser }) {
  const router = useRouter();
  const count = useCart((s) => s.lines.reduce((a, l) => a + l.quantity, 0));
  const [mounted, setMounted] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searchFocus, setSearchFocus] = useState(false);
  const catRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (catRef.current && !catRef.current.contains(e.target as Node)) setCatOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchFocus(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) {
      return;
    }
    const t = setTimeout(() => {
      fetch(`/api/catalog/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((d: { results: SearchHit[] }) => setHits(d.results.slice(0, 6)))
        .catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const submitSearch = () => {
    const term = q.trim();
    if (!term) return;
    setSearchFocus(false);
    router.push(`/shop?q=${encodeURIComponent(term)}`);
  };

  const isStaff = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const portalHref = user?.role === 'VENDOR' ? '/vendor/dashboard' : '/vendor/application';
  const portalLabel = user?.role === 'VENDOR' ? 'Vendor Dashboard' : 'Apply as Vendor';

  return (
    <header className="glass sticky top-0 z-40">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        {/* Wordmark */}
        <Link href="/" className="font-display text-xl font-semibold tracking-tight text-paper">
          Diesel Dolls
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          <Link href="/shop" className="rounded-full px-3 py-1.5 text-sm text-muted transition-colors hover:text-paper">
            Shop
          </Link>
          {!isStaff && (
            <Link
              href={portalHref}
              className="rounded-full bg-signal px-4 py-1.5 text-sm font-semibold text-ink-950 transition-colors hover:bg-signal/85"
            >
              {portalLabel}
            </Link>
          )}
          <div className="relative" ref={catRef}>
            <button
              type="button"
              onClick={() => setCatOpen((v) => !v)}
              aria-expanded={catOpen}
              className="flex items-center gap-1 rounded-full px-3 py-1.5 text-sm text-muted transition-colors hover:text-paper"
            >
              Categories
              <ChevronDown className={clsx('size-3.5 transition-transform', catOpen && 'rotate-180')} />
            </button>
            {catOpen && (
              <div className="glass-strong absolute left-0 top-full z-50 mt-2 w-72 animate-fade-up rounded-card bg-ink-900/95 p-2 shadow-2xl">
                <Link
                  href="/categories"
                  onClick={() => setCatOpen(false)}
                  className="block rounded-lg px-3 py-2 text-[13px] text-muted hover:bg-white/[0.05] hover:text-paper"
                >
                  All categories
                </Link>
                {categories.map((c) => (
                  <div key={c.slug} className="rounded-lg px-3 py-2 hover:bg-white/[0.03]">
                    <Link href={`/categories/${c.slug}`} onClick={() => setCatOpen(false)} className="text-[13px] font-medium text-paper">
                      {c.name}
                    </Link>
                    {c.children.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                        {c.children.map((ch) => (
                          <Link
                            key={ch.slug}
                            href={`/categories/${ch.slug}`}
                            onClick={() => setCatOpen(false)}
                            className="text-xs text-muted hover:text-signal"
                          >
                            {ch.name}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {categories.length === 0 && <p className="px-3 py-2 text-xs text-faint">Categories will appear here soon.</p>}
              </div>
            )}
          </div>
        </nav>

        {/* Search */}
        <div className="relative ml-auto hidden max-w-xs flex-1 lg:block" ref={searchRef}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
            }}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => setSearchFocus(true)}
                placeholder="Search drops, brands…"
                aria-label="Search products"
                className="w-full rounded-full border border-hairline bg-ink-800/60 py-2 pl-9 pr-3 text-[13px] text-paper placeholder:text-faint focus:border-signal/40 focus:outline-none"
              />
            </div>
          </form>
          {searchFocus && q.trim().length >= 2 && hits.length > 0 && (
            <div className="glass-strong absolute right-0 top-full z-50 mt-2 w-96 animate-fade-up overflow-hidden rounded-card bg-ink-900/95 shadow-2xl">
              {hits.map((h) => (
                <Link
                  key={h.slug}
                  href={`/product/${h.slug}`}
                  onClick={() => setSearchFocus(false)}
                  className="flex items-center gap-3 px-3 py-2.5 hover:bg-white/[0.05]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={h.image || PLACEHOLDER_IMG} alt="" className="size-10 shrink-0 rounded object-cover" />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-paper">{h.title}</span>
                  <span className="text-xs tabular-nums text-muted">{formatUSDShort(h.basePricePaisa)}</span>
                </Link>
              ))}
              <button
                type="button"
                onClick={submitSearch}
                className="block w-full border-t border-hairline px-3 py-2.5 text-left text-xs text-signal hover:bg-white/[0.04]"
              >
                See all results for “{q.trim()}”
              </button>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <Link
            href="/account/wishlist"
            aria-label="Wishlist"
            className="hidden rounded-full p-2 text-muted transition-colors hover:text-paper sm:block"
          >
            <Heart className="size-[18px]" />
          </Link>
          <Link href={user ? '/account' : '/auth/login'} aria-label={user ? 'Account' : 'Sign in'} className="rounded-full p-2 text-muted transition-colors hover:text-paper">
            <User className="size-[18px]" />
          </Link>
          <Link
            href="/cart"
            className="glass relative ml-1 flex items-center gap-2 rounded-full px-4 py-2 text-sm text-paper transition-colors hover:bg-white/10"
            aria-label={`Cart, ${count} items`}
          >
            <ShoppingBag className="size-4" />
            <span className="hidden sm:inline">Cart</span>
            {mounted && count > 0 && (
              <span className="rounded-full bg-signal px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-950">
                {count > 99 ? '99+' : count}
              </span>
            )}
          </Link>
          <button
            type="button"
            className="rounded-full p-2 text-muted hover:text-paper md:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {/* Mobile panel */}
      {mobileOpen && (
        <div className="border-t border-hairline bg-ink-900/95 px-4 py-4 md:hidden">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
              setMobileOpen(false);
            }}
            className="mb-3"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search…"
                aria-label="Search products"
                className="w-full rounded-full border border-hairline bg-ink-800/60 py-2 pl-9 pr-3 text-sm text-paper placeholder:text-faint focus:outline-none"
              />
            </div>
          </form>
          <div className="flex flex-col divide-y divide-white/5">
            <Link href="/shop" onClick={() => setMobileOpen(false)} className="py-2.5 text-sm text-paper">
              Shop all
            </Link>
            <Link href="/categories" onClick={() => setMobileOpen(false)} className="py-2.5 text-sm text-paper">
              Categories
            </Link>
            {categories.slice(0, 8).map((c) => (
              <Link key={c.slug} href={`/categories/${c.slug}`} onClick={() => setMobileOpen(false)} className="py-2 pl-4 text-[13px] text-muted">
                {c.name}
              </Link>
            ))}
            <Link href="/account/wishlist" onClick={() => setMobileOpen(false)} className="py-2.5 text-sm text-paper">
              Wishlist
            </Link>
            <Link href={user ? '/account' : '/auth/login'} onClick={() => setMobileOpen(false)} className="py-2.5 text-sm text-paper">
              {user ? 'My account' : 'Sign in'}
            </Link>
            <Link href="/account/track" onClick={() => setMobileOpen(false)} className="py-2.5 text-sm text-paper">
              Track order
            </Link>
            {!isStaff && (
              <Link
                href={portalHref}
                onClick={() => setMobileOpen(false)}
                className="mt-3 rounded-full bg-signal px-4 py-2.5 text-center text-sm font-semibold text-ink-950"
              >
                {portalLabel}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
