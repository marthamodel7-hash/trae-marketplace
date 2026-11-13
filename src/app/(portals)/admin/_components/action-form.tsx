'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, Field, Select, Textarea } from '@/components/ui/primitives';
import { Modal, toast } from '@/components/ui/overlay';

export type ActionField =
  | { kind: 'text'; name: string; label: string; required?: boolean; placeholder?: string; hint?: string }
  | { kind: 'textarea'; name: string; label: string; required?: boolean; placeholder?: string; hint?: string }
  | { kind: 'number'; name: string; label: string; required?: boolean; hint?: string; min?: number; max?: number }
  | { kind: 'select'; name: string; label: string; required?: boolean; options: { value: string; label: string }[]; hint?: string }
  | { kind: 'checkbox'; name: string; label: string; hint?: string }
  | { kind: 'date'; name: string; label: string; required?: boolean; hint?: string };

/**
 * Generic admin mutation control: renders a button; if `fields` are supplied it opens a
 * modal to collect them, then POSTs { ...payload, ...form } to `action` and refreshes.
 */
export function AdminActionForm({
  action,
  label,
  payload,
  fields,
  variant = 'secondary',
  size = 'sm',
  danger,
  confirmBody,
  modalTitle,
  icon,
  onDone,
  disabled,
  wide,
  hint,
}: {
  action: string;
  label: ReactNode;
  payload?: Record<string, unknown>;
  fields?: ActionField[];
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'glass';
  size?: 'sm' | 'md' | 'lg';
  danger?: boolean;
  confirmBody?: string;
  modalTitle?: string;
  icon?: ReactNode;
  onDone?: () => void;
  disabled?: boolean;
  wide?: boolean;
  hint?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const setV = (name: string, v: string | boolean) => setValues((s) => ({ ...s, [name]: v }));

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { ...(payload ?? {}) };
      for (const f of fields ?? []) {
        const v = values[f.name];
        if (f.kind === 'checkbox') body[f.name] = Boolean(v);
        else if (f.kind === 'number') body[f.name] = v === '' || v === undefined || v === null ? null : Number(v);
        else body[f.name] = typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
      }
      const res = await fetch(action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
      if (!res.ok) throw new Error(data.error ?? data.message ?? `Request failed (${res.status})`);
      toast('success', typeof data === 'object' && 'ok' in data && typeof data.ok === 'string' ? data.ok : 'Done.');
      setOpen(false);
      setValues({});
      router.refresh();
      onDone?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong.';
      setError(msg);
      toast('error', msg);
    } finally {
      setBusy(false);
    }
  }

  const useModal = (fields && fields.length > 0) || Boolean(confirmBody);

  return (
    <>
      <Button
        variant={danger ? 'danger' : variant}
        size={size}
        loading={busy && !useModal}
        disabled={disabled}
        onClick={() => (useModal ? setOpen(true) : submit())}
        type="button"
      >
        {icon}
        {label}
      </Button>

      {useModal && (
        <Modal open={open} onClose={() => !busy && setOpen(false)} title={modalTitle ?? (typeof label === 'string' ? label : 'Confirm action')} wide={wide ?? Boolean(fields && fields.length > 3)}>
          {confirmBody && <p className="mb-4 text-sm text-white/60">{confirmBody}</p>}
          {hint && <p className={confirmBody ? 'mb-4 -mt-2 text-xs text-white/40' : 'mb-4 text-xs text-white/40'}>{hint}</p>}
          {fields && fields.length > 0 && (
            <div className="space-y-4">
              {fields.map((f) => (
                <Field key={f.name} label={f.label} required={'required' in f && f.required} hint={f.hint}>
                  {f.kind === 'textarea' ? (
                    <Textarea value={String(values[f.name] ?? '')} onChange={(e) => setV(f.name, e.target.value)} placeholder={f.placeholder} />
                  ) : f.kind === 'select' ? (
                    <Select value={String(values[f.name] ?? '')} onChange={(e) => setV(f.name, e.target.value)}>
                      <option value="">Select…</option>
                      {f.options.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  ) : f.kind === 'checkbox' ? (
                    <span className="flex items-center gap-2 text-sm text-white">
                      <input type="checkbox" checked={Boolean(values[f.name])} onChange={(e) => setV(f.name, e.target.checked)} className="size-4 accent-[var(--color-signal)]" />
                      {f.label}
                    </span>
                  ) : (
                    <Input
                      type={f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : 'text'}
                      value={String(values[f.name] ?? '')}
                      onChange={(e) => setV(f.name, e.target.value)}
                      placeholder={'placeholder' in f ? f.placeholder : undefined}
                      min={'min' in f ? f.min : undefined}
                      max={'max' in f ? f.max : undefined}
                    />
                  )}
                </Field>
              ))}
            </div>
          )}
          {error && <p className="mt-4 text-sm text-danger">{error}</p>}
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={busy} type="button">
              Cancel
            </Button>
            <Button variant={danger ? 'danger' : 'primary'} size="sm" loading={busy} onClick={submit} type="button">
              {typeof label === 'string' ? label : 'Confirm'}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
