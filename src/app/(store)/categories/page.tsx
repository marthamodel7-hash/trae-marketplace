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
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-4xl tracking-tight">Categories</h1>
      <p className="mt-2 text-sm text-muted">Every cut and fit on the platform, grouped.</p>
      {cats.length === 0 ? (
        <p className="mt-16 rounded-card hairline bg-ink-900/50 px-6 py-12 text-center text-sm text-muted">
          The catalogue is being built — categories will appear here once vendors publish products.
        </p>
      ) : (
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {cats.map((c) => (
            <div key={c.slug} className="rounded-card hairline bg-ink-900/50 p-6">
              <div className="flex items-baseline justify-between gap-3">
                <Link href={`/categories/${c.slug}`} className="font-display text-lg text-paper hover:text-signal">
                  {c.name}
                </Link>
                <span className="text-xs tabular-nums text-faint">{c._count.products}</span>
              </div>
              {c.children.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {c.children.map((ch) => (
                    <Link
                      key={ch.slug}
                      href={`/categories/${ch.slug}`}
                      className="rounded-full border border-hairline px-3 py-1 text-xs text-muted transition-colors hover:border-signal/40 hover:text-paper"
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
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="h-10 w-52 animate-pulse rounded bg-ink-800" />
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-40 animate-pulse rounded-card bg-ink-900" />
            ))}
          </div>
        </div>
      }
    >
      <CategoriesInner />
    </Suspense>
  );
}
