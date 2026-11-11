'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Heart } from 'lucide-react';
import clsx from 'clsx';
import { toast } from '@/components/ui/overlay';

export function WishlistButton({
  productId,
  title,
  initialSaved = false,
}: {
  productId: string;
  title: string;
  initialSaved?: boolean;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [pending, start] = useTransition();
  const router = useRouter();

  async function toggle(e: React.MouseEvent) {
    e.preventDefault();
    start(async () => {
      try {
        const res = await fetch('/api/account/wishlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ productId }),
        });
        if (res.status === 401) {
          toast('info', 'Sign in to save items to your wishlist');
          router.push('/auth/login?next=' + encodeURIComponent(window.location.pathname));
          return;
        }
        if (!res.ok) throw new Error('wishlist failed');
        const data = (await res.json()) as { saved?: boolean };
        setSaved(Boolean(data.saved));
        toast('success', data.saved ? `Saved ${title}` : `Removed ${title}`);
      } catch {
        toast('error', 'Could not update wishlist — try again');
      }
    });
  }

  return (
    <button
      type="button"
      aria-label={saved ? `Remove ${title} from wishlist` : `Add ${title} to wishlist`}
      aria-pressed={saved}
      disabled={pending}
      onClick={toggle}
      className="glass absolute bottom-3 right-3 rounded-full p-2 text-muted opacity-0 transition-opacity duration-200 hover:text-paper group-hover:opacity-100 focus-visible:opacity-100"
    >
      <Heart className={clsx('size-4', saved && 'fill-signal text-signal')} />
    </button>
  );
}
