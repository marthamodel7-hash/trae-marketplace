import { Suspense } from 'react';
import { LoginForm } from '../../_components/auth-forms';
import { Skeleton } from '@/components/ui/primitives';

export const metadata = { title: 'Sign in — TRAЕ' };

async function Inner({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <LoginForm next={next} />;
}

export default function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl">Welcome back.</h1>
        <p className="mt-1.5 text-sm text-muted">Sign in to check out, track orders and keep your wishlist in sync.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Inner searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
