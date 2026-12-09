import Link from 'next/link';
import { Button } from '@/components/ui/primitives';

/**
 * Root 404. Covers URLs that match no route anywhere in the app (the (store)
 * group has its own for dead product/store slugs). A dead link is a sales
 * problem, not a dead end: route the visitor back into the catalog.
 */
export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <h1 data-testid="not-found-title" className="font-display text-4xl uppercase tracking-tighter text-white md:text-5xl">This one&rsquo;s off the road</h1>
      <p className="mt-4 max-w-md text-sm leading-relaxed text-white/65">
        The page you were after isn&rsquo;t here — it may have sold out, been renamed, or the link may be mistyped.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
        <Link href="/">
          <Button size="lg">Back to the storefront</Button>
        </Link>
        <Link
          href="/shop"
          className="inline-flex h-14 items-center border border-signal/40 px-10 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-signal hover:text-white"
        >
          Shop the collection
        </Link>
      </div>
      <p className="mt-8 text-xs text-white/60">
        Looking for an order? <Link href="/account/track" className="underline underline-offset-4 hover:text-white">Track it here</Link>.
      </p>
    </div>
  );
}