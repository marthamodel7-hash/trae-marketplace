import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { PRODUCT_STATUS, VENDOR_STATUS } from '@/lib/enums';
import { Skeleton, EmptyState } from '@/components/ui/primitives';
import type { ProductCardData } from '@/components/storefront/product-card';
import { WishlistGrid } from '../../_components/wishlist-grid';

export const metadata = { title: 'Wishlist — Diesel Dolls account' };

async function Inner() {
  const user = await getCurrentUser();
  if (!user) redirect('/auth/login?next=/account/wishlist');

  const wishlist = await prisma.wishlist.findUnique({ where: { userId: user.id } });
  if (!wishlist) {
    return (
      <EmptyState
        title="Your wishlist is empty"
        body="Tap the heart on any product to save it here across devices."
        action={{ label: 'Browse the shop', href: '/shop' }}
      />
    );
  }

  const items = await prisma.wishlistItem.findMany({
    where: {
      wishlistId: wishlist.id,
      product: {
        status: PRODUCT_STATUS.PUBLISHED,
        deletedAt: null,
        // VendorProfile has no soft-delete column — status is the gate.
        vendor: { status: VENDOR_STATUS.APPROVED },
      },
    },
    orderBy: { addedAt: 'desc' },
    include: {
      product: {
        select: {
          id: true,
          slug: true,
          title: true,
          basePricePaisa: true,
          compareAtPaisa: true,
          images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } },
          vendor: { select: { storeName: true, slug: true } },
          variants: { where: { active: true, stock: { gt: 0 } }, select: { id: true }, take: 1 },
        },
      },
    },
  });

  if (items.length === 0) {
    return (
      <EmptyState
        title="Your wishlist is empty"
        body="Tap the heart on any product to save it here across devices."
        action={{ label: 'Browse the shop', href: '/shop' }}
      />
    );
  }

  const cards: ProductCardData[] = items.map((wi) => ({
    id: wi.product.id,
    slug: wi.product.slug,
    title: wi.product.title,
    basePricePaisa: wi.product.basePricePaisa,
    compareAtPaisa: wi.product.compareAtPaisa,
    image: wi.product.images[0]?.url ?? null,
    vendorName: wi.product.vendor.storeName,
    vendorSlug: wi.product.vendor.slug,
    inStock: wi.product.variants.length > 0,
  }));

  return (
    <div className="space-y-6">
      <WishlistGrid initial={cards} />
      <p className="text-xs text-white/40">
        Wishlist helps us gauge demand — popular saved items may restock first.{' '}
        <Link href="/shop" className="text-white hover:underline">
          Keep exploring →
        </Link>
      </p>
    </div>
  );
}

export default function WishlistPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full" />}>
      <Inner />
    </Suspense>
  );
}
