'use client';

import { useRef, useState } from 'react';
import { Button, Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';

export type EligibleReturnItem = {
  orderItemId: string;
  titleSnapshot: string;
  variantLabel: string;
  availableQty: number;
  orderNo: string;
  storeName: string;
  daysLeft: number;
};

const REASONS: { value: string; label: string }[] = [
  { value: 'WRONG_SIZE', label: 'Wrong size' },
  { value: 'DAMAGED', label: 'Damaged in transit' },
  { value: 'NOT_AS_DESCRIBED', label: 'Not as described' },
  { value: 'DEFECTIVE', label: 'Defective / poor quality' },
  { value: 'OTHER', label: 'Something else' },
];

export function ReturnRequestForm({ eligible, policyDays }: { eligible: EligibleReturnItem[]; policyDays: number }) {
  const [orderItemId, setOrderItemId] = useState(eligible[0]?.orderItemId ?? '');
  const [quantity, setQuantity] = useState(1);
  const [reasonCode, setReasonCode] = useState('WRONG_SIZE');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [evidenceKeys, setEvidenceKeys] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const filesRef = useRef<HTMLInputElement>(null);

  const selected = eligible.find((e) => e.orderItemId === orderItemId);

  const attachPhotos = async (files: FileList) => {
    if (files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      for (const f of Array.from(files).slice(0, 6)) fd.append('files', f);
      const res = await fetch('/api/returns/evidence', { method: 'POST', body: fd });
      const data = (await res.json().catch(() => ({}))) as { keys?: string[]; error?: string };
      if (!res.ok || !data.keys) {
        setError(data.error ?? 'Photo upload failed — you can still submit the request without photos.');
        return;
      }
      setEvidenceKeys((prev) => [...prev, ...data.keys!].slice(0, 6));
      toast('success', `${data.keys.length} photo${data.keys.length > 1 ? 's' : ''} attached.`);
    } catch {
      setError('Photo upload failed — you can still submit the request without photos.');
    } finally {
      setUploading(false);
      if (filesRef.current) filesRef.current.value = '';
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !selected || uploading) return;
    setBusy(true);
    setError(null);
    const res = await fetch('/api/account/returns', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        orderItemId: selected.orderItemId,
        quantity,
        reasonCode,
        description: description.trim() || undefined,
        evidenceKeys,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; returnNo?: string };
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? 'Could not open the return request.');
      return;
    }
    setDone(data.returnNo ?? 'Return request');
    toast('success', `${data.returnNo} submitted — our team will review it.`);
  };

  if (done) {
    return (
      <div className="rounded-none border-signal/20 bg-white/[0.06] p-6 text-sm">
        <p className="font-display text-base uppercase tracking-tight text-white uppercase tracking-tight text-white text-white">Return {done} submitted.</p>
        <p className="mt-2 leading-relaxed text-white/60">
          Our team will review it — the outcome shows up in your account notifications and below. Refresh this page to see updates.
        </p>
        <Button size="sm" variant="secondary" className="mt-4" onClick={() => window.location.reload()}>
          Submit another item
        </Button>
      </div>
    );
  }

  if (eligible.length === 0) {
    return (
      <p className="rounded-none border-signal/20 bg-white/[0.02] px-5 py-8 text-center text-sm leading-relaxed text-white/60">
        Nothing is returnable right now. Returns open once a store marks your shipment delivered, and stay available for{' '}
        {policyDays} days after delivery.
      </p>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-4 rounded-none border-signal/20 bg-white/[0.02] p-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field label="Item to return" required>
          <Select
            value={orderItemId}
            onChange={(e) => {
              setOrderItemId(e.target.value);
              setQuantity(1);
            }}
          >
            {eligible.map((it) => (
              <option key={it.orderItemId} value={it.orderItemId}>
                {it.orderNo} · {it.storeName} — {it.titleSnapshot} ({it.variantLabel}) — {it.availableQty} returnable, {it.daysLeft} day
                {it.daysLeft === 1 ? '' : 's'} left
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Quantity" required hint={selected ? `Max ${selected.availableQty}` : undefined} error={error ?? undefined}>
        <Input
          type="number"
          min={1}
          max={selected?.availableQty ?? 1}
          value={quantity}
          onChange={(e) => setQuantity(Math.max(1, Math.min(selected?.availableQty ?? 1, Number(e.target.value) || 1)))}
        />
      </Field>
      <Field label="Reason" required>
        <Select value={reasonCode} onChange={(e) => setReasonCode(e.target.value)}>
          {REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Tell us what happened (optional)">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} placeholder="Photos of the item help our team decide faster." />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <p className="text-xs font-bold uppercase tracking-wideststst text-white/65">Photos (optional, up to 6)</p>
        <input
          ref={filesRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="mt-2 block text-xs text-white/60 file:mr-3 file:rounded-none file:border-0 file:bg-signal file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
          onChange={(e) => {
            if (e.target.files?.length) void attachPhotos(e.target.files);
          }}
        />
        {evidenceKeys.length > 0 && <p className="mt-1 text-xs text-success">{evidenceKeys.length} photo{evidenceKeys.length > 1 ? 's' : ''} attached</p>}
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" loading={busy} disabled={!selected || uploading}>
          Request return
        </Button>
      </div>
    </form>
  );
}
