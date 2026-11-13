'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input, Textarea } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';

type Row = { id: string; label: string; subLabel: string; duePaisa: number; collectedPaisa: number | null; deductionPaisa: number };

/** Batch COD reconciliation with honest variance display; RECONCILED triggers deferred revenue posting server-side. */
export function CodBatchReconcile({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [courierCode, setCourierCode] = useState('SANDBOX');
  const [received, setReceived] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ variance: number; posted: number } | null>(null);

  const expectedPaisa = useMemo(() => rows.filter((r) => selected.has(r.id)).reduce((a, r) => a + (r.collectedPaisa ?? 0) - r.deductionPaisa, 0), [rows, selected]);
  const receivedPaisa = Math.round((Number(received) || 0) * 100);
  const variancePaisa = expectedPaisa - receivedPaisa;

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    setResult(null);
  }

  async function submit() {
    if (selected.size === 0) {
      toast('error', 'Select at least one collection.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/cod/reconcile', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ collectionIds: [...selected], courierCode, expectedRupees: expectedPaisa / 100, receivedRupees: receivedPaisa / 100, note: note || null }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: string; error?: string; variancePaisa?: number; revenuePosted?: number };
      if (!res.ok) throw new Error(data.error ?? 'Reconciliation failed.');
      setResult({ variance: data.variancePaisa ?? 0, posted: data.revenuePosted ?? 0 });
      toast('success', data.ok ?? 'Reconciled.');
      setSelected(new Set());
      setReceived('');
      setNote('');
      router.refresh();
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Reconciliation failed.');
    } finally {
      setBusy(false);
    }
  }

  const $ = (p: number) => `$${Math.abs(p / 100).toLocaleString('en-US')}`;

  return (
    <div className="rounded-card hairline bg-black/70 p-5">
      <p className="mb-1 font-display text-base uppercase tracking-tight text-white text-white">Batch reconcile</p>
      <p className="mb-4 text-xs text-white/40">Select COD collections remitted by the courier batch, enter what actually arrived, and reconcile. On RECONCILED the service posts the deferred SALE/COMMISSION ledger for the COD sub-orders.</p>

      <div className="mb-4 max-h-72 overflow-y-auto rounded-none hairline">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-white/60">Nothing outstanding to reconcile.</p>
        ) : (
          rows.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-center gap-3 border-b border-white/5 px-3 py-2 text-sm hover:bg-white/[0.03]">
              <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="size-4 accent-[var(--color-info)]" />
              <span className="min-w-0 flex-1">
                <span className="text-white">{r.label}</span>
                <span className="block truncate text-xs text-white/40">{r.subLabel}</span>
              </span>
              <span className="tabular-nums text-white/60">{r.collectedPaisa != null ? `collected ${$(r.collectedPaisa)}` : `due ${$(r.duePaisa)}`}</span>
            </label>
          ))
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field label="Courier code" required>
          <Input value={courierCode} onChange={(e) => setCourierCode(e.target.value)} />
        </Field>
        <Field label={`Expected (batch sum)`} hint="auto-computed from selection">
          <Input value={(expectedPaisa / 100).toFixed(2)} readOnly className="opacity-70" />
        </Field>
        <Field label="Actually received ($)" required hint="money that hit the platform account">
          <Input type="number" min={0} step="0.01" value={received} onChange={(e) => setReceived(e.target.value)} />
        </Field>
      </div>

      <div className="mt-4">
        <Field label="Note (optional)">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button onClick={submit} loading={busy} disabled={selected.size === 0}>
          Reconcile {selected.size} collection(s)
        </Button>
        {selected.size > 0 && (
          <span className={`text-sm tabular-nums ${variancePaisa === 0 ? 'text-success' : 'text-danger'}`}>
            Variance: {variancePaisa === 0 ? 'balanced' : `${variancePaisa > 0 ? '+' : '−'} ${$(variancePaisa)}`}
          </span>
        )}
      </div>

      {result && (
        <div className="mt-4 rounded-none bg-success/10 px-4 py-3 text-sm">
          <p className="text-success">Reconciliation posted — variance {result.variance === 0 ? 'balanced' : $(result.variance)}.</p>
          <p className="mt-1 text-white/60">
            Revenue posted: <span className="text-white">{result.posted}</span> COD sub-order(s) now have SALE/COMMISSION in the ledger.
            {result.posted === 0 && ' (sub-orders not delivered yet keep posting gated until DELIVERED.)'}
          </p>
        </div>
      )}
    </div>
  );
}
