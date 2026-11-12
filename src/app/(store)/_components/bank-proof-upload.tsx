'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';

/** Uploads the bank-transfer receipt image for a pending order. The file goes
 *  to private storage and admins verify it in the payments portal — nothing
 *  here pretends the payment is confirmed until a human says so. */
export function BankProofUpload({ orderNo }: { orderNo: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set('orderNo', orderNo);
      fd.set('file', file);
      const res = await fetch('/api/checkout/proof', { method: 'POST', body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast('error', data.error ?? 'Upload failed — please try again.');
        return;
      }
      setDone(true);
      toast('success', 'Receipt uploaded — our team will verify it shortly.');
    } catch {
      toast('error', 'Network error — nothing was uploaded.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  if (done) {
    return (
      <p className="mt-3 rounded-none bg-success/10 px-3 py-2 text-xs leading-relaxed text-success">
        Receipt received. Your order stays on hold until our team verifies the payment.
      </p>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      <Button size="sm" variant="secondary" loading={busy} onClick={() => inputRef.current?.click()}>
        Upload transfer receipt
      </Button>
      <span className="text-xs text-white/40">JPG / PNG / WebP, up to 5&nbsp;MB — stored privately, only our team sees it.</span>
    </div>
  );
}
