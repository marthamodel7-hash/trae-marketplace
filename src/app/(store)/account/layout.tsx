import type { ReactNode } from 'react';
import { SignOutButton } from '../_components/sign-out-button';
import { AccountNav } from '../_components/account-nav';

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.4em] text-white">Your account</p>
          <h1 className="mt-2 font-display text-3xl uppercase tracking-tighter text-white uppercase tracking-tighter text-white">Everything in one place.</h1>
        </div>
        <SignOutButton />
      </div>
      <AccountNav />
      {children}
    </div>
  );
}
