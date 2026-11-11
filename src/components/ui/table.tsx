import clsx from 'clsx';
import type { ReactNode } from 'react';

export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto rounded-card hairline bg-ink-900/60">
      <table className={clsx('w-full text-left text-sm', className)}>
        <thead>
          <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-faint">
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">{children}</tbody>
      </table>
    </div>
  );
}

export function Tr({ children, className }: { children: ReactNode; className?: string }) {
  return <tr className={clsx('transition-colors hover:bg-white/[0.03]', className)}>{children}</tr>;
}

export function Td({ children, className }: { children: ReactNode; className?: string }) {
  return <td className={clsx('px-4 py-3 text-muted', className)}>{children}</td>;
}

export function Th({ children }: { children: ReactNode }) {
  return <th className="px-4 py-3 font-medium text-paper">{children}</th>;
}

/** Reusable filter/search bar row for data pages. */
export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center gap-3">{children}</div>;
}
