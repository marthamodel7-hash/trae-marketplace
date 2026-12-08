import Link from 'next/link';
import { Suspense } from 'react';
import { prisma } from '@/lib/db';
import { PUBLIC_PRODUCT_WHERE } from '@/lib/services/catalog';

async function categoryTree() {
  const cats = await prisma.category.findMany({
    where: { parentId: null, active: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: {
      name: true,
      slug: true,
      imageUrl: true,
      children: {
        where: { active: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { name: true, slug: true },
      },
      _count: { select: { products: { where: PUBLIC_PRODUCT_WHERE } } },
    },
  });
  return cats;
}

async function CategoriesInner() {
  const cats = await categoryTree();
  return (
    <div className="mx-auto max-w-7xl px-6 py-16 md:px-8 md:py-24">
      <div className="mb-12 flex flex-col gap-4">
        <p className="text-xs font-bold uppercase tracking-[0.4em] text-white/60">Collections</p>
        <h1 className="font-display text-4xl uppercase tracking-tighter text-white md:text-6xl">Shop By Category</h1>
        <div className="h-1 w-20 bg-white" />
        <p className="text-sm text-white/60">Every cut and fit on the platform, grouped.</p>
      </div>
      {cats.length === 0 ? (
        <p className="mt-16 border border-signal/15 bg-white/[0.02] px-6 py-12 text-center text-sm text-white/60">
          The catalogue is being built — categories will appear here once vendors publish products.
        </p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {cats.map((c) => (
            <div key={c.slug} className="group border border-signal/15 bg-white/[0.02] p-6 transition-colors hover:bg-white/[0.05]">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/categories/${c.slug}`} className="font-display text-xl uppercase tracking-tight text-white transition-colors group-hover:text-white/80">
                  {c.name}
                </Link>
                <span className="text-xs font-bold tabular-nums text-white/40">{c._count.products}</span>
              </div>
              {c.imageUrl && (
                <Link href={`/categories/${c.slug}`} className="mt-4 block overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.imageUrl} alt={c.name} className="aspect-[16/9] w-full object-cover grayscale transition-all duration-700 group-hover:scale-105 group-hover:grayscale-0" />
                </Link>
              )}
              {c.children.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {c.children.map((ch) => (
                    <Link
                      key={ch.slug}
                      href={`/categories/${ch.slug}`}
                      className="rounded-none border border-signal/20 px-3 py-1 text-xs text-white/60 transition-colors hover:border-signal hover:bg-signal hover:text-white"
                    >
                      {ch.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CategoriesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-6 py-16 md:px-8 md:py-24">
          <div className="mb-12 h-10 w-72 animate-pulse rounded-none bg-white/10" />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-40 animate-pulse rounded-none bg-white/[0.04]" />
            ))}
          </div>
        </div>
      }
    >
      <CategoriesInner />
    </Suspense>
  );
}
