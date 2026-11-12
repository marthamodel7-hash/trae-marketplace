import { Suspense } from 'react';
import { RegisterForm } from '../../_components/auth-forms';
import { Skeleton } from '@/components/ui/primitives';

export const metadata = { title: 'Create account — Diesel Dolls' };

async function Inner({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <RegisterForm next={next} />;
}

export default function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-tight text-white">Join Diesel Dolls.</h1>
        <p className="mt-1.5 text-sm text-white/60">One account for every store on the platform — orders, returns and wishlist included.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-80 w-full" />}>
        <Inner searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
