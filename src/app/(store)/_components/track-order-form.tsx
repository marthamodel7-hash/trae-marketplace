'use client';

import { useState } from 'react';
import { StatusPill, Button, Field, Input, Spinner } from '@/components/ui/primitives';

type TrackResult = {
  orderNo: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  placedAt: string;
  subOrders: {
    vendorOrderNo: string;
    fulfillmentStatus: string;
    vendor: { storeName: string };
    shipments: {
      status: string;
      awbNo: string | null;
      provider: { name: string } | null;
      events: { status: string; note: string | null; location: string | null; occurredAt: string; source: string }[];
    }[];
    items: { orderItem: { titleSnapshot: string; quantity: number; variantLabel: string } | null }[];
  }[];
};

export function TrackOrderForm() {
  const [orderNo, setOrderNo] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TrackResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/catalog/track?orderNo=${encodeURIComponent(orderNo.trim())}&email=${encodeURIComponent(email.trim().toLowerCase())}`);
      const data = (await res.json()) as { found: boolean; message?: string; order?: TrackResult };
      if (data.found && data.order) setResult(data.order);
      else setMessage(data.message ?? 'No order matches that number and email.');
    } catch {
      setMessage('Network error — please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={(e) => void submit(e)} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Order number" required hint="e.g. TRD-2026-000001">
          <Input value={orderNo} onChange={(e) => setOrderNo(e.target.value)} placeholder="TRD-2026-000001" className="tabular-nums" required />
        </Field>
        <Field label="Email used at checkout" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Field>
        <Button type="submit" loading={busy} className="sm:mb-0.5">
          Track
        </Button>
      </form>

      {message && <p className="rounded-none bg-danger/10 px-4 py-3 text-sm text-danger">{message}</p>}

      {busy && !result && <Spinner className="size-5 text-white" />}

      {result && (
        <div className="space-y-4 animate-fade-up">
          <div className="rounded-none border-signal/20 bg-white/[0.02] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display text-lg uppercase tracking-tight text-white uppercase tracking-tight text-white tabular-nums">{result.orderNo}</p>
                <p className="text-xs text-white/60">
                  Placed {new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(new Date(result.placedAt))}
                </p>
              </div>
              <div className="flex gap-1.5">
                <StatusPill status={result.status} />
                <StatusPill status={result.paymentStatus} />
              </div>
            </div>
          </div>

          {result.subOrders.map((vo) => (
            <div key={vo.vendorOrderNo} className="rounded-none border-signal/20 bg-white/[0.02] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-white">{vo.vendor.storeName}</p>
                  <p className="text-xs tabular-nums text-white/65">{vo.vendorOrderNo}</p>
                </div>
                <StatusPill status={vo.fulfillmentStatus} />
              </div>
              <ul className="mt-3 text-[13px] text-white/60">
                {vo.items.map((it, i) =>
                  it.orderItem ? (
                    <li key={i}>
                      <span className="break-words">{it.orderItem.quantity}× {it.orderItem.titleSnapshot}</span> <span className="break-words text-white/65">({it.orderItem.variantLabel})</span>
                    </li>
                  ) : null,
                )}
              </ul>
              {vo.shipments[0] ? (
                <div className="mt-4 border-t border-signal/20 pt-3">
                  <p className="text-xs text-white/60">
                    {vo.shipments[0].provider?.name ?? 'Courier'}
                    {vo.shipments[0].awbNo ? ` · AWB ${vo.shipments[0].awbNo}` : ''} — <span className="text-white">{vo.shipments[0].status.replaceAll('_', ' ')}</span>
                  </p>
                  {vo.shipments[0].events.length > 0 && (
                    <ol className="mt-3 space-y-2">
                      {vo.shipments[0].events.map((ev, i) => (
                        <li key={i} className="flex items-baseline gap-3 text-xs">
                          <span className="shrink-0 tabular-nums text-white/65">
                            {new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ev.occurredAt))}
                          </span>
                          <span className="text-white/60">
                            {ev.status.replaceAll('_', ' ')}
                            {ev.location ? ` — ${ev.location}` : ''}
                            {ev.note ? ` (${ev.note})` : ''}
                            {ev.source === 'SANDBOX' && <span className="ml-1 text-[10px] uppercase text-warning">sandbox</span>}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ) : (
                <p className="mt-4 border-t border-signal/20 pt-3 text-xs text-white/65">Not dispatched yet — the store is still packing.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
