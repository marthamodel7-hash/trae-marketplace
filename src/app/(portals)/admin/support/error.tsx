'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/primitives';

export default function SupportError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <section role="alert" className="rounded-card hairline bg-white/[0.02] p-6">
      <h2 className="font-display text-xl uppercase tracking-tight text-white text-white">Support could not be loaded</h2>
      <p className="mt-2 text-sm text-white/60">Please try again. If your admin access has changed, sign in with an active administrator account.</p>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Button type="button" variant="secondary" onClick={() => retry()}>Try again</Button>
        <Link href="/admin/dashboard" className="text-sm text-white hover:underline">Back to dashboard</Link>
      </div>
    </section>
  );
}
