import Link from 'next/link';
import type { ReactNode } from 'react';
import { LifeBuoy } from 'lucide-react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-black">
      <header className="border-b border-white/10 px-4 py-6 sm:px-6">
        <Link href="/" className="group flex w-fit items-center gap-2">
          <div className="flex size-10 items-center justify-center bg-signal text-white transition-transform group-hover:scale-110">
            <LifeBuoy className="size-6" fill="currentColor" aria-hidden />
          </div>
          <div className="flex flex-col leading-none">
            <span className="font-display text-xl tracking-tighter text-white">DIESEL DOLLS</span>
            <span className="text-xs font-bold tracking-[0.2em] text-white/50">FULFILLMENT</span>
          </div>
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-16 sm:px-6">
        <div className="w-full max-w-sm">
          <div className="border border-white/10 bg-black p-8">{children}</div>
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-white/40 sm:px-6">
        <Link href="/" className="transition-colors hover:text-white">
          ← Back to the store
        </Link>
        <span className="mx-2">·</span>
        <a href={`${process.env.NEXT_PUBLIC_VENDOR_URL ?? 'http://localhost:3102'}/vendor/application`} className="transition-colors hover:text-white">
          Sell on Diesel Dolls
        </a>
      </footer>
    </div>
  );
}
