'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input } from '@/components/ui/primitives';
import { ConfirmDialog, toast } from '@/components/ui/overlay';
import { apiFetch, ClientApiError } from './api-client';

export default function PayoutForm({ eligiblePaisa }: { eligiblePaisa: number }) {
  const router = useRouter();
  const [amountRupees, setAmountRupees] = useState('');
  const [note, setNote] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const amountPaisa = Math.round(Number(amountRupees || 0) * 100);
  const eligibleRupees = eligiblePaisa / 100;
  const invalid = !Number.isFinite(amountPaisa) || amountPaisa < 10000 || amountPaisa > eligiblePaisa;

  async function request() {
    setBusy(true);
    try {
      await apiFetch('/api/vendor/payouts', { method: 'POST', body: { amountPaisa, note: note || undefined } });
      toast('success', 'Payout requested — the platform team will authorize and complete it with a bank reference.');
      setConfirmOpen(false);
      setAmountRupees('');
      setNote('');
      router.refresh();
    } catch (e) {
      toast('error', e instanceof ClientApiError ? e.message : 'Payout request failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-card hairline bg-ink-900/60 p-6">
      <h2 className="font-display text-lg text-paper">Request a payout</h2>
      <p className="mt-1 text-sm text-muted">
        Eligible now: <span className="tabular-nums text-signal">Rs. {eligibleRupees.toLocaleString('en-PK', { maximumFractionDigits: 2 })}</span>
        {eligiblePaisa <= 0 && ' — earnings become eligible after the return window on delivered orders elapses.'}
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="Amount (Rs.)" required hint={`Minimum Rs. 100 · up to ${Math.floor(eligibleRupees).toLocaleString('en-PK')}`}>
          <Input inputMode="numeric" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} />
        </Field>
        <Field label="Note (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. monthly payout for November stock restock" />
        </Field>
      </div>
      <div className="mt-5 flex justify-end">
        <Button size="lg" disabled={invalid} onClick={() => setConfirmOpen(true)}>
          Request payout
        </Button>
      </div>
      {amountRupees && invalid && (
        <p className="mt-2 text-right text-xs text-danger">Enter Rs. 100 or more, not exceeding the eligible balance.</p>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Request this payout?"
        body={`You are requesting Rs. ${Number(amountRupees || 0).toLocaleString('en-PK')} to your verified bank account. Admins authorize and complete payouts; status updates arrive in notifications.`}
        confirmLabel="Send request"
        loading={busy}
        onConfirm={request}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
