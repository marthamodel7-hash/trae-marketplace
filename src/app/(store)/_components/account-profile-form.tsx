'use client';

import { useState } from 'react';
import { Button, Field, Input } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';

export function ProfileForm({ name, phone, email }: { name: string; phone: string; email: string }) {
  const [form, setForm] = useState({ name, phone });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    const res = await fetch('/api/account/profile', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: form.name.trim(), phone: form.phone.trim() || undefined }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; details?: { fieldErrors?: Record<string, string[] | undefined> } };
    if (!res.ok) {
      const eMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(data.details?.fieldErrors ?? {})) if (v?.[0]) eMap[k] = v[0];
      setErrors(eMap);
      if (Object.keys(eMap).length === 0) toast('error', data.error ?? 'Could not save profile.');
    } else {
      toast('success', 'Profile saved.');
    }
    setBusy(false);
  };

  return (
    <form onSubmit={(e) => void save(e)} className="grid max-w-xl gap-4 sm:grid-cols-2">
      <Field label="Full name" required error={errors.name}>
        <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
      </Field>
      <Field label="Phone" error={errors.phone} hint="Helps couriers reach you">
        <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" placeholder="415-555-0199" />
      </Field>
      <Field label="Email" hint="Contact support to change the sign-in email">
        <Input value={email} readOnly disabled />
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" size="sm" loading={busy}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

export function PasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch('/api/account/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(form),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? 'Could not change password.');
    } else {
      setForm({ currentPassword: '', newPassword: '' });
      toast('success', 'Password updated.');
    }
    setBusy(false);
  };

  return (
    <form onSubmit={(e) => void save(e)} className="max-w-md space-y-4">
      <Field label="Current password" required>
        <Input type="password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} autoComplete="current-password" />
      </Field>
      <Field label="New password" required hint="At least 10 characters">
        <Input type="password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} autoComplete="new-password" minLength={10} />
      </Field>
      {error && <p className="text-xs text-danger">{error}</p>}
      <Button type="submit" size="sm" loading={busy}>
        Change password
      </Button>
    </form>
  );
}
