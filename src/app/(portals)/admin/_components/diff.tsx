import clsx from 'clsx';

export type DiffCell = { current: string | null; proposed: string | null | undefined; changed: boolean };

/** Field-by-field diff table for ProductVersion review: published vs proposed. */
export function DiffTable({ rows }: { rows: { label: string; current: DiffCell }[] }) {
  const changedCount = rows.filter((r) => r.current.changed).length;
  return (
    <div className="overflow-x-auto rounded-card hairline bg-ink-900/60">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-faint">
            <th className="px-4 py-2.5 font-medium">Field</th>
            <th className="px-4 py-2.5 font-medium">Published (current)</th>
            <th className="px-4 py-2.5 font-medium">Proposed</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map((r) => (
            <tr key={r.label} className={clsx(r.current.changed ? 'bg-signal/[0.05]' : '')}>
              <td className="px-4 py-2.5 text-[13px] font-medium text-paper">
                {r.label}
                {r.current.changed && <span className="ml-2 rounded-full bg-signal/15 px-1.5 py-0.5 text-[10px] text-signal">changed</span>}
              </td>
              <td className="px-4 py-2.5 text-muted">{r.current.current ?? <span className="text-faint">—</span>}</td>
              <td className={clsx('px-4 py-2.5', r.current.changed ? 'text-paper' : 'text-faint')}>
                {r.current.changed ? (
                  r.current.proposed ?? <span className="text-faint italic">removed / empty</span>
                ) : (
                  <span className="text-faint">unchanged</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-hairline px-4 py-2 text-xs text-faint">
        {changedCount} of {rows.length} fields proposed for change{changedCount === 0 ? ' — nothing differs from the published product.' : '.'}
      </p>
    </div>
  );
}
