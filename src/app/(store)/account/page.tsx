import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { Skeleton } from '@/components/ui/primitives';
import { PasswordForm, ProfileForm } from '../_components/account-profile-form';

export const metadata = { title: 'Profile — Diesel Dolls account' };

async function Inner() {
  const user = await getCurrentUser();
  if (!user) redirect('/auth/login?next=/account');
  return (
    <div className="space-y-10">
      <section>
        <h2 className="mb-4 font-display text-lg">Your details</h2>
        <ProfileForm name={user.name} phone={user.phone ?? ''} email={user.email} />
      </section>
      <section className="border-t border-hairline pt-8">
        <h2 className="mb-1 font-display text-lg">Password</h2>
        <p className="mb-4 text-xs text-muted">Changing your password signs out every device on this account.</p>
        <PasswordForm />
      </section>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full" />}>
      <Inner />
    </Suspense>
  );
}
