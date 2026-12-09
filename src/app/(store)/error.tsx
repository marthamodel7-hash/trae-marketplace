'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '@/components/ui/primitives';

/**
 * Storefront error boundary. A failed data read must never leave a blank page:
 * the buyer gets a plain-language recovery and a route back to safety.
 */
export default function StorefrontError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[storefront]', error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <h1 data-testid="error-title" className="font-display text-4xl uppercase tracking-tighter text-white md:text-5xl">This page didn&rsquo;t load</h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-white/65">
        Your cart and account are safe. Try the page again — if it keeps failing, head back to the storefront and we&rsquo;ll keep
        your place.
      </p>
      {error?.digest && <p className="mt-3 font-mono text-xs text-white/60">Reference: {error.digest}</p>}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
        <Button size="lg" onClick={() => reset()}>
          Try again
        </Button>
        <Link
          href="/"
          className="inline-flex h-14 items-center border border-signal/40 px-10 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-signal hover:text-white"
        >
          Back to the storefront
        </Link>
      </div>
    </div>
  );
}