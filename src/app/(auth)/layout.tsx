import Link from 'next/link';
import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-black">
      <header className="border-b border-signal/20 px-4 py-6 sm:px-6">
        <Link href="/" className="group flex w-fit items-center" aria-label="Diesel Dolls — home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.jpg" alt="Diesel Dolls" className="h-11 w-auto object-contain transition-transform group-hover:scale-105" />
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-16 sm:px-6">
        <div className="w-full max-w-sm">
          <div className="border border-signal/20 bg-black p-8">{children}</div>
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-white/40 sm:px-6">
        <Link href="/" className="transition-colors hover:text-white">
          ← Back to the store
        </Link>
      </footer>
    </div>
  );
}
