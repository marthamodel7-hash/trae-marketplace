import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatPKR } from '@/lib/money';
import { SHIPMENT_STATUS } from '@/lib/enums';
import { registeredCouriers } from '@/lib/courier';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, Badge, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { AdminActionForm } from '../_components/action-form';
import { collectSearchParams, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function ShippingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const statusFilter = strParam(sp, 'shipmentStatus');
  const providerFilter = strParam(sp, 'providerId');

  const [providers, registered] = await Promise.all([
    prisma.courierProvider.findMany({ include: { services: { include: { shippingRates: true, provider: { select: { code: true } } } } }, orderBy: { code: 'asc' } }),
    Promise.resolve(registeredCouriers()),
  ]);

  const shipWhere: Prisma.ShipmentWhereInput = {
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(providerFilter ? { providerId: providerFilter } : {}),
  };
  const shipments = await prisma.shipment.findMany({
    where: shipWhere,
    include: { provider: { select: { code: true, name: true } }, vendorOrder: { select: { id: true, vendorOrderNo: true, vendor: { select: { storeName: true } }, order: { select: { id: true, orderNo: true } } } }, _count: { select: { events: true } } },
    orderBy: { bookedAt: 'desc' },
    take: 50,
  });

  const SERVICE_CODES = ['standard', 'express', 'sameday', 'economy'];
  const ZONES = ['ALL', 'Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Gujranwala'];

  return (
    <div>
      <PageHeader title="Shipping" body="Courier providers, per-zone rate tables, and live shipments. Only registered adapters can actually book/track — everything else is honest about being unconfigured." actions={<Link href="/admin/couriers" className="rounded-full bg-info/15 px-4 py-2 text-sm text-info hover:bg-info/25">Courier registry →</Link>} />

      <section className="mb-8">
        <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-faint">Providers & rate cards</p>
        {providers.length === 0 ? (
          <EmptyState title="No courier providers" body="Add one in the Courier registry." action={{ label: 'Open registry', href: '/admin/couriers' }} />
        ) : (
          <div className="space-y-4">
            {providers.map((p) => {
              const adapterOk = registered.includes(p.code);
              const cfg = (() => { try { return JSON.parse(p.config || '{}') as Record<string, unknown>; } catch { return {}; } })();
              return (
                <div key={p.id} className="rounded-card hairline bg-ink-900/70 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base text-paper">{p.name}</span>
                      <Badge tone="neutral">{p.code}</Badge>
                      {p.active ? <Badge tone="success">active</Badge> : <Badge tone="neutral">inactive</Badge>}
                      {cfg.sandbox ? <Badge tone="warning">SANDBOX</Badge> : !adapterOk ? <Badge tone="danger">adapter not configured</Badge> : null}
                    </div>
                    <AdminActionForm action={`/api/admin/couriers/${p.id}`} label={p.active ? 'Deactivate' : 'Activate'} variant={p.active ? 'danger' : 'secondary'} payload={{ active: !p.active }} confirmBody={p.active ? 'Removing from checkout options. Existing shipments unaffected.' : adapterOk ? 'Provider adapter is registered — it will be selectable at checkout.' : `Adapter for ${p.code} is NOT registered in src/lib/courier.ts — activation will be blocked.`} modalTitle={`${p.active ? 'Deactivate' : 'Activate'} ${p.code}?`} />
                  </div>

                  {!adapterOk && !cfg.sandbox && (
                    <p className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
                      No adapter is registered for {p.code}. Booking and tracking are disabled until credentials + an adapter exist in <code className="font-mono">src/lib/courier.ts</code>. Nothing here will simulate it.
                    </p>
                  )}

                  {p.services.length === 0 ? (
                    <div className="flex items-center justify-between rounded-lg bg-ink-800/40 px-4 py-3">
                      <p className="text-sm text-muted">No services yet.</p>
                      <AdminActionForm action="/api/admin/shipping/services" label="Add service" variant="secondary" payload={{ action: 'CREATE', providerId: p.id }} modalTitle="New service" fields={[{ kind: 'select', name: 'code', label: 'Service code', required: true, options: SERVICE_CODES.map((c) => ({ value: c, label: c })) }, { kind: 'text', name: 'name', label: 'Display name', required: true }, { kind: 'number', name: 'etaDays', label: 'ETA (days)', required: true, min: 0 }, { kind: 'number', name: 'baseRateRupees', label: 'Base rate (Rs)', required: true, min: 0 }, { kind: 'number', name: 'perKgRupees', label: 'Per kg (Rs)', min: 0 }]} />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {p.services.map((s) => (
                        <div key={s.id} className="rounded-lg bg-ink-800/40 p-4">
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-paper">
                              {s.name} <span className="font-mono text-xs text-faint">[{s.code}]</span> · eta {s.etaDays}d · base {formatPKR(s.baseRatePaisa)} · {formatPKR(s.perKgPaisa)}/kg
                            </p>
                            <div className="flex gap-2">
                              <AdminActionForm action="/api/admin/shipping/services" label="Edit" variant="ghost" payload={{ action: 'UPDATE', serviceId: s.id }} modalTitle={`Edit ${s.name}`} fields={[{ kind: 'text', name: 'name', label: 'Display name' }, { kind: 'number', name: 'etaDays', label: 'ETA (days)', min: 0 }, { kind: 'number', name: 'baseRateRupees', label: 'Base rate (Rs)', min: 0 }, { kind: 'number', name: 'perKgRupees', label: 'Per kg (Rs)', min: 0 }]} />
                              <AdminActionForm action="/api/admin/shipping/services" label="Delete" danger payload={{ action: 'DELETE', serviceId: s.id }} confirmBody="Deletes this service and all its zone rates." modalTitle="Delete service?" />
                              <AdminActionForm action="/api/admin/shipping/rates" label="Add rate" variant="secondary" payload={{ action: 'UPSERT', serviceId: s.id }} modalTitle={`Zone rate — ${s.name}`} fields={[{ kind: 'select', name: 'zone', label: 'Zone / city', required: true, options: ZONES.map((z) => ({ value: z, label: z })) }, { kind: 'number', name: 'rateRupees', label: 'Rate (Rs)', required: true, min: 0 }, { kind: 'number', name: 'freeOverRupees', label: 'Free over (Rs) — optional', min: 0 }]} />
                            </div>
                          </div>
                          {s.shippingRates.length === 0 ? (
                            <p className="text-xs text-faint">No zone overrides — falls back to the base rate.</p>
                          ) : (
                            <Table head={['Zone', 'Rate', 'Free over', '']}>
                              {s.shippingRates.map((r) => (
                                <Tr key={r.id}>
                                  <Td>{r.zone}</Td>
                                  <Td className="tabular-nums text-paper">{formatPKR(r.ratePaisa)}</Td>
                                  <Td className="tabular-nums">{r.freeOverPaisa != null ? formatPKR(r.freeOverPaisa) : '—'}</Td>
                                  <Td>
                                    <div className="flex justify-end gap-2">
                                      <AdminActionForm action="/api/admin/shipping/rates" label="Edit" variant="ghost" payload={{ action: 'UPSERT', serviceId: s.id, zone: r.zone }} modalTitle={`Edit ${r.zone} rate`} fields={[{ kind: 'number', name: 'rateRupees', label: 'Rate (Rs)', required: true, min: 0 }, { kind: 'number', name: 'freeOverRupees', label: 'Free over (Rs)', min: 0 }]} />
                                      <AdminActionForm action="/api/admin/shipping/rates" label="Delete" danger payload={{ action: 'DELETE', rateId: r.id }} confirmBody={`Remove the ${r.zone} rate for ${s.name}?`} modalTitle="Delete rate?" />
                                    </div>
                                  </Td>
                                </Tr>
                              ))}
                            </Table>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] uppercase tracking-[0.14em] text-faint">Shipments ({shipments.length})</p>
          <form className="flex flex-wrap gap-2" method="get">
            <select name="providerId" defaultValue={providerFilter} className="rounded-lg bg-ink-800/70 hairline px-3 py-1.5 text-xs text-paper focus:outline-none">
              <option value="">All providers</option>
              {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select name="shipmentStatus" defaultValue={statusFilter} className="rounded-lg bg-ink-800/70 hairline px-3 py-1.5 text-xs text-paper focus:outline-none">
              <option value="">All statuses</option>
              {Object.values(SHIPMENT_STATUS).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="submit" className="rounded-lg bg-info/15 px-3 py-1.5 text-xs text-info hover:bg-info/25">Filter</button>
          </form>
        </div>

        {shipments.length === 0 ? (
          <EmptyState title="No shipments match" />
        ) : (
          <Table head={['AWB / tracking', 'Sub-order', 'Vendor', 'Provider', 'Status', 'Events', 'Actions']}>
            {shipments.map((sh) => {
              const sandbox = sh.provider?.code === 'SANDBOX';
              return (
                <Tr key={sh.id}>
                  <Td className="font-mono text-xs">
                    <div>{sh.awbNo ?? '—'}</div>
                    <div className="text-faint">{sh.trackingCode ?? ''}</div>
                  </Td>
                  <Td><Link href={`/admin/orders/${sh.vendorOrder.order.id}`} className="text-xs text-paper hover:underline">{sh.vendorOrder.vendorOrderNo}</Link></Td>
                  <Td className="text-xs">{sh.vendorOrder.vendor.storeName}</Td>
                  <Td className="text-xs">{sh.provider ? `${sh.provider.name}${sandbox ? ' (SANDBOX)' : ''}` : <span className="text-faint">unassigned</span>}</Td>
                  <Td><StatusPill status={sh.status} /></Td>
                  <Td className="tabular-nums text-xs">{sh._count.events}</Td>
                  <Td>
                    <div className="flex flex-wrap justify-end gap-2">
                      <AdminActionForm action="/api/admin/shipping/tracking" label="Manual event" variant="secondary" payload={{ action: 'ADD_EVENT', shipmentId: sh.id }} modalTitle="Manual tracking event" fields={[{ kind: 'select', name: 'status', label: 'Status', required: true, options: Object.values(SHIPMENT_STATUS).map((s) => ({ value: s, label: s.replace(/_/g, ' ') })) }, { kind: 'text', name: 'location', label: 'Location' }, { kind: 'text', name: 'note', label: 'Note' }]} />
                      {sandbox && (
                        <AdminActionForm action="/api/admin/shipping/tracking" label="Sync (SANDBOX)" variant="ghost" payload={{ action: 'SYNC_SANDBOX', shipmentId: sh.id }} confirmBody="SANDBOX only — fabricates a labeled event; not real courier data." modalTitle="Sandbox sync" />
                      )}
                    </div>
                  </Td>
                </Tr>
              );
            })}
          </Table>
        )}
      </section>
    </div>
  );
}
