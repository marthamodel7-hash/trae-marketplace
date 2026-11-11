'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { clsx } from 'clsx';

const NAV = [
  { href: '/account', label: 'Profile', exact: true },
  { href: '/account/addresses', label: 'Addresses' },
  { href: '/account/orders', label: 'Orders' },
  { href: '/account/returns', label: 'Returns' },
  { href: '/account/wishlist', label: 'Wishlist' },
  { href: '/account/track', label: 'Track order' },
];

export function AccountNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Account sections" className="mb-8 w-fit max-w-full overflow-x-auto rounded-full hairline bg-ink-900/60 p-1 text-sm">
      {NAV.map((n) => {
        const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            className={clsx(
              'inline-block whitespace-nowrap rounded-full px-4 py-1.5 transition-colors',
              active ? 'bg-paper font-medium text-ink-950' : 'text-muted hover:bg-white/[0.06] hover:text-paper',
            )}
          >
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
