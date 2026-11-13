import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/layout/portal-shell';
import { Badge, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { collectSearchParams, intParam, pager, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

const ROLE_TONE: Record<string, 'info' | 'signal' | 'neutral'> = {
  ADMIN: 'info',
  VENDOR: 'signal',
  CUSTOMER: 'neutral',
};

export default async function AuditLogsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const action = strParam(sp, 'action');
  const entityType = strParam(sp, 'entityType');
  const actorRole = strParam(sp, 'actorRole');
  const entityId = strParam(sp, 'entityId');
  const from = strParam(sp, 'from');
  const to = strParam(sp, 'to');
  const page = intParam(sp, 'page');

  const dateWhere: Prisma.AuditLogWhereInput['createdAt'] = {};
  if (from) dateWhere.gte = new Date(from);
  if (to) dateWhere.lte = new Date(`${to}T23:59:59.999Z`);

  const where: Prisma.AuditLogWhereInput = {
    ...(action ? { action: { contains: action } } : {}),
    ...(entityType ? { entityType: { contains: entityType } } : {}),
    ...(actorRole ? { actorRole } : {}),
    ...(entityId ? { entityId } : {}),
    ...(from || to ? { createdAt: dateWhere } : {}),
  };

  const [total, roles, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ select: { actorRole: true }, distinct: ['actorRole'], where: { actorRole: { not: null } }, orderBy: { actorRole: 'asc' } }),
    prisma.auditLog.findMany({
      where,
      include: { actor: { select: { email: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 50,
      take: 50,
    }),
  ]);
  const paged = pager(total, page, 50);

  return (
    <div>
      <PageHeader
        title="Audit log"
        body="Immutable record of every privileged action across the platform — moderation, finance, logistics, and configuration changes. Entries cannot be edited or deleted."
      />

      <Toolbar>
        <form className="flex flex-wrap items-center gap-2 text-sm" method="get">
          <input type="text" name="action" defaultValue={action} placeholder="Action (e.g. PAYOUT_COMPLETED)" className="w-56 rounded-none bg-black hairline px-3 py-2 text-white placeholder:text-white/40 focus:outline-none" />
          <input type="text" name="entityType" defaultValue={entityType} placeholder="Entity type" className="w-40 rounded-none bg-black hairline px-3 py-2 text-white placeholder:text-white/40 focus:outline-none" />
          <input type="text" name="entityId" defaultValue={entityId} placeholder="Entity ID" className="w-40 rounded-none bg-black hairline px-3 py-2 font-mono text-xs text-white placeholder:text-white/40 focus:outline-none" />
          <select name="actorRole" defaultValue={actorRole} className="rounded-none bg-black hairline px-3 py-2 text-white focus:outline-none">
            <option value="">All actors</option>
            {roles.map((r) => (
              <option key={r.actorRole} value={r.actorRole!}>
                {r.actorRole}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-xs text-white/60">
            From
            <input type="date" name="from" defaultValue={from} className="rounded-none bg-black hairline px-2 py-1.5 text-white focus:outline-none" />
          </label>
          <label className="flex items-center gap-1 text-xs text-white/60">
            To
            <input type="date" name="to" defaultValue={to} className="rounded-none bg-black hairline px-2 py-1.5 text-white focus:outline-none" />
          </label>
          <button type="submit" className="rounded-none bg-white/15 px-4 py-2 text-sm text-white transition-colors hover:bg-white/25">
            Filter
          </button>
          {(action || entityType || entityId || actorRole || from || to) && (
            <Link href="/admin/audit-logs" className="rounded-none px-3 py-2 text-sm text-white/40 hover:text-white">
              Reset
            </Link>
          )}
        </form>
      </Toolbar>

      <p className="mb-4 text-xs text-white/40">
        {total.toLocaleString()} event{total === 1 ? '' : 's'} matched.
      </p>

      {logs.length === 0 ? (
        <EmptyState title="No events" body="No audit entries match these filters." />
      ) : (
        <div className="space-y-2">
          {logs.map((log) => {
            let metaPretty: string | null = null;
            if (log.meta) {
              try {
                metaPretty = JSON.stringify(JSON.parse(log.meta), null, 2);
              } catch {
                metaPretty = log.meta;
              }
            }
            return (
              <div key={log.id} className="rounded-card hairline bg-white/[0.02] px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-xs text-white/40 tabular-nums">{new Date(log.createdAt).toLocaleString('en-GB')}</span>
                  <Badge tone={ROLE_TONE[log.actorRole ?? ''] ?? 'neutral'}>{log.actorRole ?? 'SYSTEM'}</Badge>
                  <span className="text-sm font-medium text-white">{log.action}</span>
                  <span className="text-xs text-white/60">
                    on {log.entityType}
                    {log.entityId && (
                      <>
                        {' · '}
                        <Link href={`/admin/${entityRoute(log.entityType, log.entityId)}`} className="font-mono text-white hover:underline">
                          {log.entityId.slice(0, 12)}…
                        </Link>
                      </>
                    )}
                  </span>
                  <span className="ml-auto text-xs text-white/40">{log.ip ?? 'no ip'}</span>
                </div>
                <div className="mt-1 text-xs text-white/40">
                  {log.actor ? `${log.actor.name ?? '—'} · ${log.actor.email}` : 'system / no actor'}
                </div>
                {metaPretty && (
                  <details className="mt-2">
                    <summary className="cursor-pointer select-none text-xs text-white/60 hover:text-white">view metadata</summary>
                    <pre className="mt-2 overflow-x-auto rounded-none bg-black p-3 font-mono text-xs leading-relaxed text-white/60">{metaPretty}</pre>
                  </details>
                )}
              </div>
            );
          })}
        </div>
      )}

      {paged.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm text-white/60">
          <span>
            Page {paged.page} / {paged.pages} · {total}
          </span>
          {paged.page > 1 && (
            <Link href={`/admin/audit-logs?${new URLSearchParams({ ...sp, page: String(paged.page - 1) })}`} className="text-white hover:underline">
              ← Prev
            </Link>
          )}
          {paged.page < paged.pages && (
            <Link href={`/admin/audit-logs?${new URLSearchParams({ ...sp, page: String(paged.page + 1) })}`} className="text-white hover:underline">
              Next →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** Map an entityType to the admin detail route segment for its id, best-effort. */
function entityRoute(entityType: string, entityId: string): string {
  const t = entityType.toLowerCase();
  if (t === 'vendorprofile' || t === 'vendor') return `vendors/${entityId}`;
  if (t === 'vendorapplication') return `vendors/applications/${entityId}`;
  if (t === 'order') return `orders/${entityId}`;
  if (t === 'product' || t === 'productversion') return `products/review?focus=${entityId}`;
  if (t === 'payment') return 'payments';
  if (t === 'returnrequest') return 'returns';
  if (t === 'refund') return 'refunds';
  if (t === 'payoutrequest') return 'payouts';
  if (t === 'user' || t === 'customer') return `customers/${entityId}`;
  if (t === 'shipment') return 'shipping';
  if (t === 'codcollection' || t === 'codreconciliation') return 'cod-reconciliation';
  if (t === 'category') return 'categories';
  if (t === 'commissionrule') return 'commissions';
  return 'audit-logs';
}
