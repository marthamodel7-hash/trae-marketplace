'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui/primitives';
import { syncCartFromServer } from '@/app/(store)/_components/cart-client';

type ApiBody = { error?: string; code?: string } & Record<string, unknown>;

function nextPath(next: string | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: ApiBody }> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let data: ApiBody = {};
  try {
    data = (await res.json()) as ApiBody;
  } catch {
    /* non-JSON error body */
  }
  return { ok: res.ok, status: res.status, data };
}

/* ---------------- Login ---------------- */

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const { ok, data } = await postJson('/api/auth/login', { email, password });
    if (!ok) {
      setError(data.error ?? 'Sign-in failed.');
      setBusy(false);
      return;
    }
    // Adopt the merged server cart (guest cart was folded in at login).
    await syncCartFromServer();
    const role = (data.user as { role?: string } | undefined)?.role;
    // Admins and vendors belong to their own deployed portals (own host, own
    // session cookie) — send them to that portal's login, not a route here.
    const portalHome =
      role === 'ADMIN' || role === 'SUPER_ADMIN'
        ? `${process.env.NEXT_PUBLIC_ADMIN_URL ?? 'http://localhost:3101'}/auth/login?next=/admin/dashboard`
        : role === 'VENDOR'
          ? `${process.env.NEXT_PUBLIC_VENDOR_URL ?? 'http://localhost:3102'}/auth/login?next=/vendor`
          : '/';
    if (portalHome.startsWith('/')) {
      router.push(next ? nextPath(next) : portalHome);
      router.refresh();
    } else {
      window.location.href = portalHome;
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <Field label="Email" required>
        <Input id="login-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </Field>
      <Field label="Password" required>
        <Input id="login-password" name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </Field>
      {error && <p className="text-xs font-bold uppercase tracking-wider text-danger">{error}</p>}
      <Button type="submit" size="lg" className="w-full" loading={busy}>
        Sign in
      </Button>
      <p className="text-center text-xs text-white/60">
        <Link href="/auth/forgot" className="transition-colors hover:text-white">
          Forgot password?
        </Link>
      </p>
      <p className="text-center text-xs text-white/65">
        New here?{' '}
        <Link href={`/auth/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-bold text-white underline underline-offset-4 hover:text-white/70">
          Create an account
        </Link>
      </p>
    </form>
  );
}

/* ---------------- Register ---------------- */

export function RegisterForm({ next }: { next?: string }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    setGeneral(null);
    const { ok, status, data } = await postJson('/api/auth/register', { ...form, phone: form.phone.trim() || undefined });
    if (!ok) {
      if (status === 422) {
        const d = data.details as { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] } | undefined;
        const eMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(d?.fieldErrors ?? {})) if (v?.[0]) eMap[k] = v[0];
        setErrors(eMap);
        setGeneral(d?.formErrors?.[0] ?? (Object.keys(eMap).length === 0 ? (data.error ?? 'Please check the form.') : null));
      } else if (status === 409) {
        setErrors({ email: data.error ?? 'That email is already registered.' });
      } else {
        setGeneral(data.error ?? 'Registration failed.');
      }
      setBusy(false);
      return;
    }
    await syncCartFromServer();
    router.push(nextPath(next));
    router.refresh();
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <Field label="Full name" required error={errors.name}>
        <Input id="register-name" name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
      </Field>
      <Field label="Email" required error={errors.email}>
        <Input id="register-email" name="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
      </Field>
      <Field label="Phone (optional)" error={errors.phone} hint="e.g. 415-555-0199 — helps the courier reach you">
        <Input id="register-phone" name="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" inputMode="tel" />
      </Field>
      <Field label="Password" required error={errors.password} hint="At least 10 characters">
        <Input id="register-password" name="password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
      </Field>
      {general && <p className="text-xs font-bold uppercase tracking-wider text-danger">{general}</p>}
      <Button type="submit" size="lg" className="w-full" loading={busy}>
        Create account
      </Button>
      <p className="text-center text-xs text-white/60">
        We sign you in immediately — your guest cart is kept and merged.
      </p>
      <p className="text-center text-xs text-white/65">
        Already registered?{' '}
        <Link href={`/auth/login${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="font-bold text-white underline underline-offset-4 hover:text-white/70">
          Sign in
        </Link>
      </p>
    </form>
  );
}

/* ---------------- Forgot ---------------- */

export function ForgotForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; devLink?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const { ok, data } = await postJson('/api/auth/forgot', { email });
    if (!ok) {
      setError(data.error ?? 'Something went wrong. Try again shortly.');
      setBusy(false);
      return;
    }
    setResult({ message: data.message as string, devLink: (data.devResetLink as string | undefined) ?? undefined });
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-none bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-warning">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
        <span>Email delivery is not configured in this build. In production this link is emailed — here it is shown on screen instead.</span>
      </div>
      {result ? (
        <div className="space-y-4 border border-signal/20 bg-white/[0.02] p-4">
          <p className="text-sm text-white/60">{result.message}</p>
          {result.devLink && (
            <Link href={result.devLink} className="inline-block break-all text-sm font-bold text-white underline underline-offset-4 hover:text-white/70">
              Open reset link
            </Link>
          )}
          <button type="button" onClick={() => setResult(null)} className="block text-xs text-white/65 transition-colors hover:text-white">
            Use a different email
          </button>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <Field label="Account email" required error={error ?? undefined}>
            <Input id="forgot-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            Send reset link
          </Button>
        </form>
      )}
      <p className="text-center text-xs text-white/65">
        <Link href="/auth/login" className="transition-colors hover:text-white">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

/* ---------------- Reset ---------------- */

export function ResetForm({ initialToken }: { initialToken?: string }) {
  const router = useRouter();
  const [token, setToken] = useState(initialToken ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const { ok, data } = await postJson('/api/auth/reset', { token, password });
    setBusy(false);
    if (!ok) {
      setError(data.error ?? 'Reset failed.');
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <p className="font-display text-lg uppercase tracking-tight text-white">Password updated.</p>
        <p className="text-sm text-white/60">All previous sessions were signed out for safety.</p>
        <Link href="/auth/login">
          <Button size="lg" className="w-full">
            Sign in with the new password
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-none bg-warning/10 px-3 py-2.5 text-xs leading-relaxed text-warning">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
        <span>This link came from the on-screen reset notice — email delivery is not configured in this build yet.</span>
      </div>
      <Field label="Reset token" required error={error ?? undefined}>
        <Input id="reset-token" name="token" value={token} onChange={(e) => setToken(e.target.value)} className="font-mono text-xs" required />
      </Field>
      <Field label="New password" required hint="At least 10 characters">
        <Input id="reset-password" name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={10} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={busy}>
        Reset password
      </Button>
      <p className="text-center text-xs text-white/65">
        <Link href="/auth/login" className="transition-colors hover:text-white">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
