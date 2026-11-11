import Link from 'next/link';
import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-ink-950">
      <header className="px-4 py-6 sm:px-6">
        <Link href="/" className="font-display text-xl tracking-[0.3em] text-paper">
          TRAЕ
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
        <div className="w-full max-w-sm">
          <div className="rounded-card hairline glass-strong p-6 sm:p-8">{children}</div>
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-[11px] text-faint sm:px-6">
        <Link href="/" className="hover:text-muted">
          ← Back to the store
        </Link>
        <span className="mx-2">·</span>
        <Link href="/vendor/application" className="hover:text-muted">
          Sell on TRAЕ
        </Link>
      </footer>
    </div>
  );
}
