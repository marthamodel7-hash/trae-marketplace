import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { registeredCouriers } from '@/lib/courier';
import { PageHeader } from '@/components/layout/portal-shell';
import { Badge, EmptyState, StatusPill } from '@/components/ui/primitives';
import { Table, Td, Tr } from '@/components/ui/table';
import { AdminActionForm } from '../_components/action-form';

export const dynamic = 'force-dynamic';

export default async function CouriersPage() {
  await requireAdminPage();
  const [providers, registered] = await Promise.all([
    prisma.courierProvider.findMany({ orderBy: { code: 'asc' }, include: { _count: { select: { shipments: true, services: true } } } }),
    Promise.resolve(registeredCouriers()),
  ]);

  const cfg = (s: string | null) => { try { return JSON.parse(s || '{}') as Record<string, unknown>; } catch { return {}; } };

  return (
    <div>
      <PageHeader
        title="Courier Registry"
        body="Add or toggle courier provide$A provider only functions when its adapter is registered and credentials exist in src/lib/courier.ts — otherwise it stays honestly disabled."
        actions={<Link href="/admin/shipping" className="rounded-none bg-white/15 px-4 py-2 text-sm text-white hover:bg-white/25">Rates & shipments →</Link>}
      />

      <div className="mb-6 rounded-card hairline bg-black/70 p-5">
        <p className="mb-1 text-xs font-bold uppercase tracking-widestst text-white/40">Registered adapters</p>
        <p className="mb-4 text-sm text-white/60">
          Only these codes have a working adapter right now: {registered.map((r) => <Badge key={r} tone={r === 'SANDBOX' ? 'warning' : 'info'} className="mx-1">{r}</Badge>)}
        </p>
        <AdminActionForm
          action="/api/admin/couriers"
          label="Add provider"
          variant="primary"
          modalTitle="Add courier provider"
          fields={[
            { kind: 'text', name: 'code', label: 'Provider code (UPPERCASE, e.g. TRAX)', required: true, hint: 'Must match an adapter code in src/lib/courier.ts to function' },
            { kind: 'text', name: 'name', label: 'Display name', required: true },
            { kind: 'checkbox', name: 'active', label: 'Activate (only succeeds if an adapter is registered)' },
          ]}
          hint="Creating a provider without a registered adapter is allowed for planning, but booking/tracking will refuse to run — no fake shipments."
        />
      </div>

      {providers.length === 0 ? (
        <EmptyState title="No providers registered" />
      ) : (
        <Table head={['Code', 'Name', 'Adapter', 'Sandbox', 'Services', 'Shipments', 'Status', 'Actions']}>
          {providers.map((p) => {
            const adapterOk = registered.includes(p.code);
            const c = cfg(p.config);
            return (
              <Tr key={p.id}>
                <Td className="font-mono text-white">{p.code}</Td>
                <Td>{p.name}</Td>
                <Td>{adapterOk ? <Badge tone="success">registered</Badge> : <Badge tone="danger">not configured</Badge>}</Td>
                <Td>{c.sandbox ? <Badge tone="warning">sandbox</Badge> : <span className="text-xs text-white/40">no</span>}</Td>
                <Td className="tabular-nums">{p._count.services}</Td>
                <Td className="tabular-nums">{p._count.shipments}</Td>
                <Td><StatusPill status={p.active ? 'ACTIVE' : 'PENDING'} /></Td>
                <Td>
                  <div className="flex justify-end gap-2">
                    {p.active ? (
                      <AdminActionForm action={`/api/admin/couriers/${p.id}`} label="Deactivate" variant="ghost" payload={{ active: false }} confirmBody="Remove from checkout. Existing shipments keep their history." modalTitle="Deactivate provider?" />
                    ) : (
                      <AdminActionForm action={`/api/admin/couriers/${p.id}`} label="Activate" variant="secondary" payload={{ active: true }} confirmBody={adapterOk ? 'Provider adapter is registered — it will be selectable at checkout.' : `Adapter for ${p.code} is NOT registered. Activation will be refused.`} modalTitle="Activate provider?" />
                    )}
                    <AdminActionForm action={`/api/admin/couriers/${p.id}`} label="Rename" variant="ghost" payload={{}} modalTitle="Rename provider" fields={[{ kind: 'text', name: 'name', label: 'Display name', required: true }]} />
                  </div>
                </Td>
              </Tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}
