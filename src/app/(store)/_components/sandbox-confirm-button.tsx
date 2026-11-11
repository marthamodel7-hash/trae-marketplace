'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';

/** Sandbox-only "pay now" control. Hits /api/checkout/sandbox-confirm which
 *  flips the order to CONFIRMED and the Payment to VERIFIED — labelled sandbox
 *  end to end; no real money moves. */
export function SandboxConfirmButton({ orderNo }: { orderNo: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/checkout/sandbox-confirm', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderNo }),
      });
      const data = (await res.json()) as { error?: string; sandbox?: boolean };
      if (!res.ok) {
        toast('error', data.error ?? 'Sandbox confirmation failed.');
        return;
      }
      toast('success', 'Sandbox payment verified — order confirmed.');
      router.refresh();
    } catch {
      toast('error', 'Network error — nothing was charged (sandbox).');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button size="sm" variant="secondary" loading={busy} onClick={() => void confirm()}>
      Simulate card payment (sandbox)
    </Button>
  );
}
