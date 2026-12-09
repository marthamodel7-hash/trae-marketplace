'use client';

import { useState } from 'react';
import { Check, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { Button, Field, Input, Select } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';

export type AddressRow = {
  id: string;
  label: string | null;
  recipient: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string | null;
  isDefault: boolean;
};

const STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];

const EMPTY = { label: '', recipient: '', phone: '', line1: '', line2: '', city: '', state: 'California', postalCode: '' };

function toForm(a: AddressRow) {
  return { label: a.label ?? '', recipient: a.recipient, phone: a.phone, line1: a.line1, line2: a.line2 ?? '', city: a.city, state: a.state, postalCode: a.postalCode ?? '' };
}

type EditTarget = { mode: 'create' } | { mode: 'edit'; id: string } | null;

export function AddressBook({ initial }: { initial: AddressRow[] }) {
  const [addresses, setAddresses] = useState(initial);
  const [editing, setEditing] = useState<EditTarget>(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const startCreate = () => {
    setForm(EMPTY);
    setErrors({});
    setEditing({ mode: 'create' });
  };
  const startEdit = (a: AddressRow) => {
    setForm(toForm(a));
    setErrors({});
    setEditing({ mode: 'edit', id: a.id });
  };

  const applyServerList = (list: unknown) => {
    if (Array.isArray(list)) setAddresses(list as AddressRow[]);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !editing) return;
    setBusy(true);
    setErrors({});
    const url = editing.mode === 'edit' ? `/api/account/addresses/${editing.id}` : '/api/account/addresses';
    const res = await fetch(url, {
      method: editing.mode === 'edit' ? 'PUT' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...form, province: form.state, label: form.label.trim() || undefined, line2: form.line2.trim() || undefined, postalCode: form.postalCode.trim() || undefined }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      details?: { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] };
      address?: AddressRow;
      addresses?: unknown;
    };
    if (!res.ok) {
      const eMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(data.details?.fieldErrors ?? {})) if (v?.[0]) eMap[k] = v[0];
      setErrors(eMap);
      if (Object.keys(eMap).length === 0) toast('error', data.error ?? 'Could not save the address.');
      setBusy(false);
      return;
    }
    // Re-fetch the full list from the server (single source of truth for defaults).
    const listRes = await fetch('/api/account/addresses', { method: 'GET' });
    if (listRes.ok) {
      const listData = (await listRes.json().catch(() => ({}))) as { addresses?: unknown };
      applyServerList(listData.addresses);
    } else if (data.address) {
      setAddresses((prev) => (editing.mode === 'edit' ? prev.map((a) => (a.id === data.address!.id ? data.address! : a)) : [...prev, data.address!]));
    }
    setEditing(null);
    setBusy(false);
    toast('success', editing.mode === 'edit' ? 'Address updated.' : 'Address saved.');
  };

  const remove = async (a: AddressRow) => {
    if (!confirm(`Remove the address “${a.label || a.line1}”?`)) return;
    const res = await fetch(`/api/account/addresses/${a.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      toast('error', data.error ?? 'Could not delete the address.');
      return;
    }
    setAddresses((prev) => prev.filter((x) => x.id !== a.id));
    toast('success', 'Address removed.');
  };

  const makeDefault = async (a: AddressRow) => {
    const res = await fetch(`/api/account/addresses/${a.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isDefault: true }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      toast('error', data.error ?? 'Could not change the default address.');
      return;
    }
    setAddresses((prev) => prev.map((x) => ({ ...x, isDefault: x.id === a.id })));
  };

  return (
    <div className="space-y-6">
      {addresses.length === 0 && !editing && (
        <p className="rounded-none border-signal/20 bg-white/[0.02] px-5 py-8 text-center text-sm text-white/60">
          No saved addresses yet. Orders can still be placed with a new address at checkout — saving one makes future checkouts faster.
        </p>
      )}

      {addresses.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {addresses.map((a) => (
            <div key={a.id} className={`rounded-none p-5 border-signal/20 ${a.isDefault ? 'border-white/40 bg-white/[0.04]' : 'bg-white/[0.02]'}`}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-bold text-white">
                  {a.recipient}
                  {a.label && <span className="ml-2 text-xs text-white/65">({a.label})</span>}
                </p>
                {a.isDefault && (
                  <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widestst text-white">
                    <Star className="size-3 fill-current" /> default
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-white/60">
                {a.line1}
                {a.line2 ? `, ${a.line2}` : ''}
                <br />
                {a.city}, {a.state}
                {a.postalCode ? ` ${a.postalCode}` : ''}
                <br />
                {a.phone}
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button type="button" onClick={() => startEdit(a)} className="flex items-center gap-1 text-xs text-white/60 hover:text-white" title="Edit">
                  <Pencil className="size-3" /> Edit
                </button>
                {!a.isDefault && (
                  <button type="button" onClick={() => void makeDefault(a)} className="flex items-center gap-1 text-xs text-white/60 hover:text-white" title="Make default">
                    <Check className="size-3" /> Set default
                  </button>
                )}
                <button type="button" onClick={() => void remove(a)} className="ml-auto flex items-center gap-1 text-xs text-danger/80 hover:text-danger" title="Delete">
                  <Trash2 className="size-3" /> Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <form onSubmit={(e) => void submit(e)} className="grid gap-4 rounded-none border-signal/20 bg-white/[0.02] p-5 sm:grid-cols-2">
          <Field label="Recipient" required error={errors.recipient}>
            <Input value={form.recipient} onChange={(e) => setForm({ ...form, recipient: e.target.value })} autoComplete="name" />
          </Field>
          <Field label="Phone" required error={errors.phone} hint="e.g. 415-555-0199">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Street address" required error={errors.line1}>
              <Input value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} placeholder="House / flat, street, area" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Apartment / floor (optional)">
              <Input value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} />
            </Field>
          </div>
          <Field label="City" required error={errors.city} hint="Shipping is quoted per city">
            <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </Field>
          <Field label="State" required>
            <Select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>
              {STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Postal code (optional)">
            <Input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
          </Field>
          <Field label="Label (optional)" hint="Home, office…">
            <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} maxLength={40} />
          </Field>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" loading={busy}>
              {editing.mode === 'edit' ? 'Update address' : 'Save address'}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={startCreate} className="flex items-center gap-2 text-sm text-white hover:underline">
          <Plus className="size-4" /> Add a new address
        </button>
      )}
    </div>
  );
}
