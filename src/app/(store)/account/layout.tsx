import type { ReactNode } from 'react';
import { SignOutButton } from '../_components/sign-out-button';
import { AccountNav } from '../_components/account-nav';

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-signal">Your account</p>
          <h1 className="mt-2 font-display text-3xl">Everything in one place.</h1>
        </div>
        <SignOutButton />
      </div>
      <AccountNav />
      {children}
    </div>
  );
}
