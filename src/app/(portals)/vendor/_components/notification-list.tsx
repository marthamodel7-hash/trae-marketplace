'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';
import { apiFetch } from './api-client';

export type NotificationItem = { id: string; title: string; body: string; link: string | null; createdAt: string; unread: boolean };

export default function NotificationList({ items }: { items: NotificationItem[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  async function toggle(n: NotificationItem) {
    setBusyId(n.id);
    try {
      await apiFetch(`/api/vendor/notifications/${n.id}`, { method: 'PATCH', body: { read: n.unread } });
      router.refresh();
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Could not update notification.');
    } finally {
      setBusyId(null);
    }
  }

  if (items.length === 0) {
    return <p className="rounded-card hairline bg-ink-900/60 px-6 py-10 text-center text-sm text-muted">No notifications yet. Decisions, payouts and support replies land here.</p>;
  }

  return (
    <ul className="divide-y divide-white/5 rounded-card hairline bg-ink-900/60">
      {items.map((n) => (
        <li key={n.id} className={`px-5 py-4 ${n.unread ? '' : 'opacity-60'}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className={`text-sm ${n.unread ? 'text-paper' : 'text-muted'}`}>
                {n.unread && <span className="mr-2 inline-block size-1.5 rounded-full bg-signal align-middle" aria-label="unread" />}
                {n.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-faint">{n.body}</p>
              <p className="mt-1 text-[11px] text-faint">{n.createdAt.slice(0, 16).replace('T', ' ')}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {n.link && (
                <a href={n.link} className="text-xs text-signal hover:underline">
                  open
                </a>
              )}
              <Button variant="ghost" size="sm" loading={busyId === n.id} onClick={() => toggle(n)}>
                {n.unread ? 'Mark read' : 'Mark unread'}
              </Button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
