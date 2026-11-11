import Link from 'next/link';
import clsx from 'clsx';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { formatPKR, discountPercent } from '@/lib/money';

/* ---------- Button ---------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'glass';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
};

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-signal/60 focus-visible:outline-offset-2',
        size === 'sm' && 'h-8 px-3.5 text-[13px]',
        size === 'md' && 'h-10 px-5 text-sm',
        size === 'lg' && 'h-12 px-7 text-[15px] tracking-wide',
        variant === 'primary' && 'bg-paper text-ink-950 hover:bg-white',
        variant === 'secondary' && 'bg-transparent text-paper hairline hover:bg-glass',
        variant === 'ghost' && 'bg-transparent text-muted hover:text-paper',
        variant === 'danger' && 'bg-danger/15 text-danger hairline hover:bg-danger/25',
        variant === 'glass' && 'glass-strong text-paper hover:bg-white/10',
        className,
      )}
      {...rest}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  );
}

/* ---------- Inputs ---------- */

const fieldBase =
  'w-full rounded-lg bg-ink-800/70 hairline px-3.5 py-2.5 text-sm text-paper placeholder:text-faint focus:outline-none focus:border-signal/50 focus:bg-ink-800 transition-colors';

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx(fieldBase, className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={clsx(fieldBase, 'min-h-24', className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx(fieldBase, 'appearance-none', className)} {...rest}>
      {children}
    </select>
  );
}

export function Field({ label, error, hint, children, required }: { label: string; error?: string; hint?: string; children: ReactNode; required?: boolean }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[13px] font-medium text-muted">
        {label}
        {required && <span className="text-danger"> *</span>}
      </span>
      {children}
      {hint && !error && <span className="block text-xs text-faint">{hint}</span>}
      {error && <span className="block text-xs text-danger">{error}</span>}
    </label>
  );
}

/* ---------- Display ---------- */

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'signal'; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-wide uppercase',
        tone === 'neutral' && 'bg-ink-700 text-muted',
        tone === 'success' && 'bg-success/12 text-success',
        tone === 'warning' && 'bg-warning/12 text-warning',
        tone === 'danger' && 'bg-danger/12 text-danger',
        tone === 'info' && 'bg-info/12 text-info',
        tone === 'signal' && 'bg-signal/12 text-signal',
        className,
      )}
    >
      {children}
    </span>
  );
}

const STATUS_TONES: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'signal'> = {
  PUBLISHED: 'success', APPROVED: 'success', DELIVERED: 'success', PAID: 'success', COMPLETED: 'success', RECONCILED: 'success', ACTIVE: 'success',
  PENDING: 'warning', REQUESTED: 'warning', AWAITING_VERIFICATION: 'warning', AWAITING: 'warning', PACKED: 'warning', CORRECTIONS_REQUESTED: 'warning', UNDER_REVIEW: 'warning',
  REJECTED: 'danger', FAILED: 'danger', CANCELLED: 'danger', SUSPENDED: 'danger', DISPUTED: 'danger', EXCEPTION: 'danger', UNPAID: 'danger',
  DISPATCHED: 'info', IN_TRANSIT: 'info', PROCESSING: 'info', CONFIRMED: 'info', COLLECTED: 'info', REMITTED: 'info',
  DRAFT: 'neutral', ARCHIVED: 'neutral', SUPERSEDED: 'neutral',
};

export function StatusPill({ status }: { status: string }) {
  const tone = STATUS_TONES[status] ?? 'neutral';
  const label = status.replace(/_/g, ' ').toLowerCase();
  return (
    <Badge tone={tone}>
      <span className="capitalize">{label}</span>
    </Badge>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded-lg bg-ink-700/70', className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={clsx('animate-spin', className ?? 'size-5')} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2.5" opacity="0.25" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: { label: string; href: string } | ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card hairline bg-ink-900/50 px-8 py-16 text-center">
      <p className="font-display text-lg text-paper">{title}</p>
      {body && <p className="mt-2 max-w-sm text-sm text-muted">{body}</p>}
      {action && (
        <div className="mt-6">
          {typeof action === 'object' && 'href' in action ? (
            <Link href={action.href}>
              <Button size="sm">{action.label}</Button>
            </Link>
          ) : (
            action
          )}
        </div>
      )}
    </div>
  );
}

/** Price display — compareAt only rendered when a genuine discount exists. */
export function Price({ paisa, compareAtPaisa, size = 'md' }: { paisa: number; compareAtPaisa?: number | null; size?: 'sm' | 'md' | 'lg' }) {
  const off = discountPercent(paisa, compareAtPaisa);
  return (
    <span className="inline-flex items-baseline gap-2">
      <span
        className={clsx(
          'font-medium text-paper tabular-nums',
          size === 'sm' && 'text-[13px]',
          size === 'md' && 'text-sm',
          size === 'lg' && 'text-xl tracking-tight',
        )}
      >
        {formatPKR(paisa)}
      </span>
      {off !== null && compareAtPaisa && (
        <span className="text-xs text-faint line-through tabular-nums">{formatPKR(compareAtPaisa)}</span>
      )}
      {off !== null && <span className="text-[11px] font-medium text-signal">−{off}%</span>}
    </span>
  );
}
