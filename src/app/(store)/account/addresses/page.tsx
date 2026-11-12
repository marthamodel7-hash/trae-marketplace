import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { Skeleton } from '@/components/ui/primitives';
import { AddressBook, type AddressRow } from '../../_components/address-book';

export const metadata = { title: 'Addresses — Diesel Dolls account' };

async function Inner() {
  const user = await getCurrentUser();
  if (!user) redirect('/auth/login?next=/account/addresses');
  const rows = await prisma.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
  const addresses: AddressRow[] = rows.map((a) => ({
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
  }));
  return <AddressBook initial={addresses} />;
}

export default function AddressesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg uppercase tracking-tight text-white">Saved addresses</h2>
        <p className="mt-1 text-sm text-white/60">Shipping is calculated by ZIP code — the default address is pre-selected at checkout.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-48 w-full" />}>
        <Inner />
      </Suspense>
    </div>
  );
}
