import { Suspense } from 'react';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { StorefrontHeader, type HeaderCategory } from '@/components/layout/storefront-header';
import { StorefrontFooter } from '@/components/layout/storefront-footer';

async function topCategories(): Promise<HeaderCategory[]> {
  const cats = await prisma.category.findMany({
    where: { parentId: null, active: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    take: 12,
    select: { name: true, slug: true, children: { where: { active: true }, orderBy: { sortOrder: 'asc' }, take: 10, select: { name: true, slug: true } } },
  });
  return cats;
}

/** Session read → streamed behind Suspense. */
async function Header() {
  const user = await getCurrentUser();
  const categories = await topCategories();
  return <StorefrontHeader categories={categories} user={user ? { name: user.name, role: user.role } : null} />;
}

function HeaderFallback() {
  return <div className="sticky top-0 z-50 h-20 border-b border-signal/20 bg-black/80" aria-hidden />;
}

export default function StoreLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col bg-black text-white selection:bg-signal selection:text-white">
      <Suspense fallback={<HeaderFallback />}>
        <Header />
      </Suspense>
      <main className="flex-1">{children}</main>
      <Suspense fallback={<div className="h-40 border-t border-signal/20 bg-black" aria-hidden />}>
        <StorefrontFooter />
      </Suspense>
    </div>
  );
}
