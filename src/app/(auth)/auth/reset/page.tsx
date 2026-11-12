import { Suspense } from 'react';
import { ResetForm } from '../../_components/auth-forms';
import { Skeleton } from '@/components/ui/primitives';

export const metadata = { title: 'Choose a new password — Diesel Dolls' };

async function Inner({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <ResetForm initialToken={token} />;
}

export default function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-tight text-white">New password.</h1>
        <p className="mt-1.5 text-sm text-white/60">Choose something long you don&apos;t use elsewhere.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <Inner searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
