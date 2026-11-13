import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { LEDGER_TYPE } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, Badge, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr } from '@/components/ui/table';
import { AdminActionForm } from '../_components/action-form';

export const dynamic = 'force-dynamic';

export default async function CommissionsPage() {
  await requireAdminPage();

  const [rules, vendors] = await Promise.all([
    prisma.commissionRule.findMany({ orderBy: { effectiveFrom: 'desc' }, take: 100 }),
    prisma.vendorProfile.findMany({ select: { id: true, storeName: true, commissionBps: true, status: true }, orderBy: { storeName: 'asc' } }),
  ]);

  // group by month (SQLite has no month func via groupBy, so bucket in JS)
  const byMonth = new Map<string, number>();
  const entries = await prisma.ledgerEntry.findMany({ where: { entryType: LEDGER_TYPE.COMMISSION }, select: { createdAt: true, amountPaisa: true } });
  for (const e of entries) {
    const k = e.createdAt.toISOString().slice(0, 7);
    byMonth.set(k, (byMonth.get(k) ?? 0) + e.amountPaisa);
  }
  const months = [...byMonth.entries()].sort((a, b) => b[0].localeCompare(a[0]));

  const activePlatform = rules.find((r) => r.scope === 'PLATFORM' && r.active);

  return (
    <div>
      <PageHeader title="Commissions" body="Platform take-rate. Rules are never edited in place — creating a new rule supersedes the previous one; history stays queryable." />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-card hairline bg-black/70 p-5">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widestst text-white/40">Platform rules (supersede-style history)</p>
            <AdminActionForm
              action="/api/admin/commissions"
              label="New platform rule"
              variant="primary"
              modalTitle="Create commission rule"
              fields={[
                { kind: 'number', name: 'rateBps', label: 'Rate in basis points (1050 = 10.50%)', required: true, min: 0, max: 5000, hint: 'Integer 0–5000' },
                { kind: 'checkbox', name: 'excludesShipping', label: 'Commission excludes shipping (products only)' },
                { kind: 'date', name: 'effectiveFrom', label: 'Effective from (optional — default now)' },
              ]}
              hint={`Current active: ${activePlatform ? `${(activePlatform.rateBps / 100).toFixed(2)}%` : 'none — settings default applies'}. Creating this deactivates the previous active platform rule.`}
            />
          </div>
          <Table head={['Rate', 'Base', 'Effective from', 'State']}>
            {rules.filter((r) => r.scope === 'PLATFORM').map((r) => (
              <Tr key={r.id}>
                <Td className="tabular-nums text-white">{(r.rateBps / 100).toFixed(2)}%</Td>
                <Td className="text-xs">{r.excludesShipping ? 'products only' : 'products + shipping'}</Td>
                <Td className="text-xs tabular-nums">{r.effectiveFrom.toISOString().slice(0, 10)}</Td>
                <Td>{r.active ? <Badge tone="success">active</Badge> : <Badge tone="neutral">superseded</Badge>}</Td>
              </Tr>
            ))}
          </Table>
          {rules.filter((r) => r.scope === 'PLATFORM').length === 0 && <EmptyState title="No platform rules yet" body="The settings default commission is in force." />}
        </section>

        <section className="rounded-card hairline bg-black/70 p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-widestst text-white/40">Vendor overrides (stored on profile)</p>
            <AdminActionForm
              action="/api/admin/commissions/vendor"
              label="Set vendor override"
              variant="secondary"
              modalTitle="Vendor commission override"
              wide
              fields={[
                { kind: 'select', name: 'vendorId', label: 'Vendor', required: true, options: vendors.map((v) => ({ value: v.id, label: `${v.storeName}${v.commissionBps != null ? ` (${(v.commissionBps / 100).toFixed(2)}%)` : ''}` })) },
                { kind: 'number', name: 'commissionBps', label: 'Rate bps (leave empty to remove the override)', min: 0, max: 5000 },
              ]}
              hint="Overrides take effect for new delivered sub-orders; past sales keep the rate audited at sale time."
            />
          </div>
          <Table head={['Vendor', 'Rate', 'Status']}>
            {vendors.filter((v) => v.commissionBps != null).map((v) => (
              <Tr key={v.id}>
                <Td><Link href={`/admin/vendors/${v.id}`} className="text-white hover:underline">{v.storeName}</Link></Td>
                <Td className="tabular-nums text-white">{(v.commissionBps! / 100).toFixed(2)}%</Td>
                <Td><StatusPill status={v.status} /></Td>
              </Tr>
            ))}
          </Table>
          {vendors.filter((v) => v.commissionBps != null).length === 0 && <p className="text-sm text-white/60">No vendor overrides — everyone pays the platform rate.</p>}
        </section>
      </div>

      <section className="mt-6 rounded-card hairline bg-black/70 p-5">
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Commission earned per month (from ledger)</p>
        {months.length === 0 ? (
          <p className="text-sm text-white/60">No commission posted yet.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            {months.map(([m, paisa]) => (
              <div key={m} className="rounded-none bg-black p-3 text-center">
                <p className="text-xs text-white/40">{m}</p>
                <p className="mt-1 text-sm tabular-nums text-success">{formatUSD(Math.abs(paisa))}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
