'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';

type Setting = string | number | boolean | string[];
type Values = Record<string, Setting>;

function CheckRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-card hairline bg-white/[0.02] px-3 py-2.5">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-info)]" />
      <span className="min-w-0">
        <span className="block text-sm text-white">{label}</span>
        {hint && <span className="block text-xs text-white/40">{hint}</span>}
      </span>
    </label>
  );
}

export function SettingsForm({
  initial,
  serviceCodes,
}: {
  initial: Values;
  serviceCodes: string[];
}) {
  const router = useRouter();
  const [v, setV] = useState<Values>(initial);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const set = (k: string, val: Setting) => setV((s) => ({ ...s, [k]: val }));

  async function save(group: string, keys: string[]) {
    setBusyKey(group);
    setError(null);
    try {
      const body: Record<string, unknown> = {};
      for (const k of keys) body[k] = v[k];
      const res = await fetch('/api/admin/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { error?: string; ok?: string };
      if (!res.ok) throw new Error(data.error ?? `Save failed (${res.status})`);
      toast('success', data.ok ?? `${group} saved.`);
      router.refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong.';
      setError(msg);
      toast('error', msg);
    } finally {
      setBusyKey(null);
    }
  }

  const num = (k: string) => (typeof v[k] === 'number' ? String(v[k]) : String(v[k] ?? ''));
  const toggleIn = (k: string, val: string, on: boolean) => {
    const cur = Array.isArray(v[k]) ? (v[k] as string[]) : [];
    const next = on ? Array.from(new Set([...cur, val])) : cur.filter((x) => x !== val);
    set(k, next);
  };
  const has = (k: string, val: string) => Array.isArray(v[k]) && (v[k] as string[]).includes(val);

  const cardEnabled = has('payment.methods.enabled', 'CARD');

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-danger">{error}</p>}

      {/* Commission */}
      <Group
        title="Commission & revenue"
        body="Default take-rate applied when a vendor has no override and no platform category rule matches. All rates are basis points (100 bps = 1%)."
        busy={busyKey === 'Commission'}
        onSave={() => save('Commission', ['commission.default.bps', 'commission.excludeShipping'])}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Default commission (bps)" hint="0–5000 bps. e.g. 1000 = 10%">
            <Input type="number" min={0} max={5000} value={num('commission.default.bps')} onChange={(e) => set('commission.default.bps', Number(e.target.value) || 0)} />
          </Field>
          <div className="flex items-end">
            <CheckRow
              label="Exclude shipping from commission base"
              hint="Charge commission on item value only."
              checked={v['commission.excludeShipping'] === true}
              onChange={(on) => set('commission.excludeShipping', on)}
            />
          </div>
        </div>
      </Group>

      {/* Settlement */}
      <Group
        title="Settlement & returns window"
        body="How long order funds sit before they become withdrawable by vendors, aligned to the customer return window."
        busy={busyKey === 'Settlement'}
        onSave={() => save('Settlement', ['settlement.returnWindowDays'])}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Return / settlement window (days)" hint="Payouts released after this many days post-delivery.">
            <Input type="number" min={0} value={num('settlement.returnWindowDays')} onChange={(e) => set('settlement.returnWindowDays', Number(e.target.value) || 0)} />
          </Field>
        </div>
      </Group>

      {/* Payments */}
      <Group
        title="Payment methods"
        body="Which checkout methods shoppers can pick. Only adapters actually configured will move money — everything else stays in honest sandbox state."
        busy={busyKey === 'Payments'}
        onSave={() => save('Payments', ['payment.methods.enabled', 'payment.bank.instructions'])}
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <CheckRow label="Cash on Delivery" hint="Reconciled via the COD flow." checked={has('payment.methods.enabled', 'COD')} onChange={(on) => toggleIn('payment.methods.enabled', 'COD', on)} />
            <CheckRow label="Bank transfer" hint="Manual verification queue." checked={has('payment.methods.enabled', 'BANK_TRANSFER')} onChange={(on) => toggleIn('payment.methods.enabled', 'BANK_TRANSFER', on)} />
            <CheckRow label="Card / wallet" hint="Requires a live gateway." checked={has('payment.methods.enabled', 'CARD')} onChange={(on) => toggleIn('payment.methods.enabled', 'CARD', on)} />
          </div>
          {cardEnabled && (
            <p className="rounded-card border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
              Card is enabled but no live gateway is onboarded — the registry only ships a SANDBOX card adapter. Orders paid with Card run against the sandbox and must be treated as non-binding until a real provider is configured.
            </p>
          )}
          <Field label="Bank transfer instructions" hint="Shown to shoppers at checkout when Bank transfer is selected.">
            <Textarea rows={4} value={String(v['payment.bank.instructions'] ?? '')} onChange={(e) => set('payment.bank.instructions', e.target.value)} />
          </Field>
        </div>
      </Group>

      {/* Return policy */}
      <Group
        title="Return policy"
        body="Consumer-facing return terms rendered on product and order pages."
        busy={busyKey === 'Returns'}
        onSave={() => save('Returns', ['returns.policyDays', 'returns.policyText'])}
      >
        <div className="space-y-4">
          <Field label="Return window (days)" hint="Days after delivery a return may be opened.">
            <Input type="number" min={0} value={num('returns.policyDays')} onChange={(e) => set('returns.policyDays', Number(e.target.value) || 0)} className="sm:max-w-[240px]" />
          </Field>
          <Field label="Policy text">
            <Textarea rows={4} value={String(v['returns.policyText'] ?? '')} onChange={(e) => set('returns.policyText', e.target.value)} />
          </Field>
        </div>
      </Group>

      {/* Shipping */}
      <Group
        title="Shipping defaults"
        body="Order-level free-shipping threshold and the service auto-selected when nothing better matches a zone."
        busy={busyKey === 'Shipping'}
        onSave={() => save('Shipping', ['shipping.freeOverPaisa', 'shipping.defaultService'])}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Free shipping over ($)" hint="Stored in cents internally; enter dollars here.">
            <Input
              type="number"
              min={0}
              value={typeof v['shipping.freeOverPaisa'] === 'number' ? String(Math.trunc((v['shipping.freeOverPaisa'] as number) / 100)) : ''}
              onChange={(e) => set('shipping.freeOverPaisa', Math.round((Number(e.target.value) || 0) * 100))}
            />
          </Field>
          <Field label="Default service code" hint="Matches a CourierService code.">
            <Select value={String(v['shipping.defaultService'] ?? '')} onChange={(e) => set('shipping.defaultService', e.target.value)}>
              {serviceCodes.length === 0 && <option value={String(v['shipping.defaultService'] ?? 'standard')}>standard</option>}
              {serviceCodes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Group>

      {/* Vendor docs */}
      <Group
        title="Vendor onboarding"
        body="Documents a seller must upload before their application can be approved."
        busy={busyKey === 'Vendor docs'}
        onSave={() => save('Vendor docs', ['vendor.docsRequired'])}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['CNIC_FRONT', 'Tax ID (front)'],
            ['CNIC_BACK', 'Tax ID (back)'],
            ['BUSINESS_REG', 'Business registration'],
            ['BANK_PROOF', 'Bank proof'],
            ['NTN', 'NTN certificate'],
            ['OTHER', 'Other'],
          ].map(([code, label]) => (
            <CheckRow key={code} label={label} checked={has('vendor.docsRequired', code)} onChange={(on) => toggleIn('vendor.docsRequired', code, on)} />
          ))}
        </div>
      </Group>

      {/* Platform */}
      <Group
        title="Platform identity"
        busy={busyKey === 'Platform'}
        onSave={() => save('Platform', ['platform.name'])}
      >
        <Field label="Platform name" hint="Used across receipts and emails.">
          <Input value={String(v['platform.name'] ?? '')} onChange={(e) => set('platform.name', e.target.value)} className="sm:max-w-[360px]" />
        </Field>
      </Group>
    </div>
  );
}

function Group({
  title,
  body,
  busy,
  onSave,
  children,
}: {
  title: string;
  body?: string;
  busy: boolean;
  onSave: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-card hairline bg-black p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-base uppercase tracking-tight text-white text-white">{title}</h2>
          {body && <p className="mt-1 text-xs text-white/60">{body}</p>}
        </div>
        <Button size="sm" variant="primary" loading={busy} onClick={onSave} type="button">
          Save {title}
        </Button>
      </div>
      {children}
    </section>
  );
}
