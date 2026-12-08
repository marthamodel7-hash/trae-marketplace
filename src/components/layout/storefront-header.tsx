'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Heart, LifeBuoy, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import clsx from 'clsx';
import { useCart } from '@/stores/cart';
import { formatUSDShort } from '@/lib/money';

export type HeaderCategory = { name: string; slug: string; children: { name: string; slug: string }[] };
export type HeaderUser = { name: string; role: string } | null;

type SearchHit = { slug: string; title: string; basePricePaisa: number; image: string | null };

const PLACEHOLDER_IMG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="100"><rect width="100%" height="100%" fill="#0a0a0a"/></svg>',
  );

/** Vendor applications live in the separate vendor portal (trae-vendor). */
const VENDOR_APPLY_URL = `${process.env.NEXT_PUBLIC_VENDOR_URL ?? 'http://localhost:3102'}/vendor/application`;

const NAV = [
  { label: 'Home', href: '/' },
  { label: 'Shop All', href: '/shop' },
  { label: 'Collections', href: '/categories' },
  { label: 'Tracking', href: '/account/track' },
];

export function StorefrontHeader({ categories, user }: { categories: HeaderCategory[]; user: HeaderUser }) {
  const router = useRouter();
  const pathname = usePathname();
  const count = useCart((s) => s.lines.reduce((a, l) => a + l.quantity, 0));
  const [mounted, setMounted] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searchFocus, setSearchFocus] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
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

  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/10 bg-black/80 backdrop-blur-md">
      <div className="mx-auto flex h-20 max-w-7xl items-center gap-4 px-6 lg:gap-8 lg:px-8">
        {/* Logo */}
        <Link href="/" className="group flex shrink-0 items-center gap-2">
          <div className="flex size-10 shrink-0 items-center justify-center bg-signal text-white transition-transform group-hover:scale-110">
            <LifeBuoy className="size-6" fill="currentColor" aria-hidden />
          </div>
          <div className="flex flex-col leading-none">
            <span className="whitespace-nowrap font-display text-xl tracking-tighter">DIESEL DOLLS</span>
            <span className="whitespace-nowrap text-xs font-bold tracking-[0.2em] text-white/50">FULFILLMENT</span>
          </div>
        </Link>

        {/* Desktop nav — only at xl so the row never overflows at lg */}
        <nav className="hidden xl:flex xl:gap-8" aria-label="Primary">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                'whitespace-nowrap text-xs font-bold uppercase tracking-widest transition-colors hover:text-white',
                pathname === item.href ? 'text-white' : 'text-white/60',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Search */}
        <div className="relative ml-auto hidden w-full max-w-[180px] flex-1 md:block lg:max-w-[220px] xl:max-w-xs" ref={searchRef}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
            }}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => setSearchFocus(true)}
                placeholder="Search drops, brands…"
                aria-label="Search products"
                className="w-full rounded-none border border-white/10 bg-white/5 py-2.5 pl-9 pr-3 text-xs text-white placeholder:text-white/40 focus:border-signal focus:outline-none transition-colors"
              />
            </div>
          </form>
          {searchFocus && q.trim().length >= 2 && hits.length > 0 && (
            <div className="absolute right-0 top-full z-50 mt-2 w-96 animate-fade-up overflow-hidden border border-white/10 bg-black/95 shadow-2xl">
              {hits.map((h) => (
                <Link
                  key={h.slug}
                  href={`/product/${h.slug}`}
                  onClick={() => setSearchFocus(false)}
                  className="flex items-center gap-3 px-3 py-2.5 hover:bg-white/[0.05]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={h.image || PLACEHOLDER_IMG} alt="" className="size-10 shrink-0 object-cover" />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-white">{h.title}</span>
                  <span className="text-xs tabular-nums text-white/60">{formatUSDShort(h.basePricePaisa)}</span>
                </Link>
              ))}
              <button
                type="button"
                onClick={submitSearch}
                className="block w-full border-t border-white/10 px-3 py-2.5 text-left text-xs font-bold uppercase tracking-widest text-white/60 hover:bg-white/[0.04] hover:text-white"
              >
                See all results for “{q.trim()}”
              </button>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-4 md:gap-5">
          <a
            href={`${VENDOR_APPLY_URL}`}
            className="hidden items-center whitespace-nowrap bg-signal px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-brand-bright md:inline-flex xl:px-5"
          >
            Apply as Vendor
          </a>
          <Link href="/account/wishlist" aria-label="Wishlist" className="group hidden sm:block">
            <Heart className="size-6 text-white/60 transition-colors group-hover:text-white" />
          </Link>
          <Link href={user ? '/account' : '/auth/login'} aria-label={user ? 'Account' : 'Sign in'} className="group">
            <User className="size-6 text-white/60 transition-colors group-hover:text-white" />
          </Link>
          <Link href="/cart" className="group relative" aria-label={`Cart, ${count} items`}>
            <ShoppingBag className="size-6 text-white/60 transition-colors group-hover:text-white" />
            {mounted && count > 0 && (
              <span className="absolute -right-2 -top-2 flex size-4 items-center justify-center rounded-none bg-signal text-[10px] font-bold text-white">
                {count > 99 ? '99+' : count}
              </span>
            )}
          </Link>
          <button
            type="button"
            className="text-white/60 hover:text-white xl:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </div>

      {/* Mobile panel */}
      {mobileOpen && (
        <div className="absolute left-0 top-20 w-full border-b border-white/10 bg-black/95 px-6 py-8 xl:hidden">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
              setMobileOpen(false);
            }}
            className="mb-6"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search…"
                aria-label="Search products"
                className="w-full rounded-none border border-white/10 bg-white/5 py-2.5 pl-9 pr-3 text-xs text-white placeholder:text-white/40 focus:border-signal focus:outline-none transition-colors"
              />
            </div>
          </form>
          <div className="flex flex-col gap-6">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="text-lg font-display uppercase tracking-wider text-white"
              >
                {item.label}
              </Link>
            ))}
            <div className="flex flex-col gap-4 border-t border-white/10 pt-6">
              {categories.slice(0, 6).map((c) => (
                <Link
                  key={c.slug}
                  href={`/categories/${c.slug}`}
                  onClick={() => setMobileOpen(false)}
                  className="text-sm text-white/60 transition-colors hover:text-white"
                >
                  {c.name}
                </Link>
              ))}
              <Link
                href="/account/wishlist"
                onClick={() => setMobileOpen(false)}
                className="text-sm text-white/60 transition-colors hover:text-white"
              >
                Wishlist
              </Link>
              <Link
                href={user ? '/account' : '/auth/login'}
                onClick={() => setMobileOpen(false)}
                className="text-sm text-white/60 transition-colors hover:text-white"
              >
                {user ? 'My account' : 'Sign in'}
              </Link>
              <a
                href={`${VENDOR_APPLY_URL}`}
                onClick={() => setMobileOpen(false)}
                className="inline-flex w-fit items-center bg-signal px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-white"
              >
                Apply as Vendor
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
