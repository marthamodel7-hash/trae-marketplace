import Link from 'next/link';

/** Compact table link cell for ids/titles in dense admin tables. */
export function LinkCell({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-white underline-offset-2 hover:underline decoration-hairline">
      {children}
    </Link>
  );
}
