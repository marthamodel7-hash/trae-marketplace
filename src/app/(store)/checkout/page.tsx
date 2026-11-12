import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CreditCard } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { SETTINGS_KEYS } from '@/lib/enums';
import { getSetting } from '@/lib/settings';
import { loadCartForRequest } from '@/lib/services/cart';
import { CheckoutForm, type CheckoutAddress, type CheckoutLine } from '../_components/checkout-form';
import { Skeleton } from '@/components/ui/primitives';

export const metadata = { title: 'Checkout — Diesel Dolls' };

async function CheckoutInner() {
  const user = await getCurrentUser();
  if (!user) redirect('/auth/login?next=/checkout');

  const [addresses, cart, enabled] = await Promise.all([
    prisma.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] }),
    loadCartForRequest(user),
    getSetting<string[]>(SETTINGS_KEYS.PAYMENT_METHODS_ENABLED),
  ]);

  const methods = Array.isArray(enabled) && enabled.length > 0 ? enabled : ['COD', 'BANK_TRANSFER'];

  return (
    <CheckoutForm
      addresses={addresses.map<CheckoutAddress>((a) => ({
        id: a.id,
        label: a.label,
        recipient: a.recipient,
        phone: a.phone,
        line1: a.line1,
        line2: a.line2,
        city: a.city,
        state: a.province,
        postalCode: a.postalCode,
        isDefault: a.isDefault,
      }))}
      lines={cart.lines.map<CheckoutLine>((l) => ({
        variantId: l.variantId,
        productId: l.productId,
        slug: l.slug,
        title: l.title,
        vendorName: l.vendorName,
        image: l.image,
        size: l.size,
        color: l.color,
        unitPricePaisa: l.unitPricePaisa,
        quantity: l.quantity,
        stock: l.stock,
        available: l.available,
      }))}
      enabledMethods={methods}
    />
  );
}

export default function CheckoutPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-16 md:px-8 md:py-24">
      <div className="mb-12 flex items-end justify-between gap-4">
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.4em] text-white/60">
            <CreditCard className="size-4" /> Secure checkout
          </p>
          <h1 className="font-display text-4xl uppercase tracking-tighter text-white md:text-6xl">Almost Yours</h1>
          <div className="h-1 w-20 bg-white" />
          <p className="max-w-xl text-sm leading-relaxed text-white/60">
            Prices and stock are re-verified on our servers at the moment of order. Multi-vendor carts split into one
            shipment per store — you&apos;ll see the shipping charge for each before you confirm.
          </p>
        </div>
        <Link href="/cart" className="hidden text-xs font-bold uppercase tracking-widest text-white/60 underline-offset-4 hover:text-white hover:underline sm:block">
          Back to cart
        </Link>
      </div>
      <Suspense
        fallback={
          <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
            <div className="space-y-4">
              <Skeleton className="h-10 w-48" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
            <Skeleton className="h-72 w-full" />
          </div>
        }
      >
        <CheckoutInner />
      </Suspense>
    </div>
  );
}
