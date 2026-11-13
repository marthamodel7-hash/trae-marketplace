import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { RETURN_STATUS } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, Badge, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { AdminActionForm } from '../_components/action-form';
import { DocViewer } from '../_components/doc-viewer';
import { collectSearchParams, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function ReturnsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const status = strParam(sp, 'status') || RETURN_STATUS.REQUESTED;
  const focus = strParam(sp, 'focus');

  const where: Prisma.ReturnRequestWhereInput = status ? { status } : {};
  const [requests, counts] = await Promise.all([
    prisma.returnRequest.findMany({
      where,
      include: {
        order: { select: { id: true, orderNo: true, userId: true, user: { select: { name: true, email: true } } } },
        vendorOrder: { select: { id: true, vendorOrderNo: true, vendor: { select: { id: true, storeName: true } } } },
        items: true,
        evidence: true,
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
    }),
    prisma.returnRequest.groupBy({ by: ['status'], _count: true }),
  ]);
  // ReturnItem only carries the scalar orderItemId — join OrderItem manually.
  const orderItemById = new Map<string, { titleSnapshot: string; variantLabel: string; quantity: number; lineTotalPaisa: number }>();
  const orderItemIds = requests.flatMap((r) => r.items.map((i) => i.orderItemId));
  if (orderItemIds.length > 0) {
    const orderItems = await prisma.orderItem.findMany({
      where: { id: { in: [...new Set(orderItemIds)] } },
      select: { id: true, titleSnapshot: true, variantLabel: true, quantity: true, lineTotalPaisa: true },
    });
    for (const oi of orderItems) orderItemById.set(oi.id, { titleSnapshot: oi.titleSnapshot, variantLabel: oi.variantLabel, quantity: oi.quantity, lineTotalPaisa: oi.lineTotalPaisa });
  }
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;

  return (
    <div>
      <PageHeader title="Returns" body="Customer return requests with evidence. Approving creates a Refund and posts the ledger reversal immediately; the refund is completed once the bank transfer reference exists." />
      <Toolbar>
        <div className="flex flex-wrap gap-2 text-xs">
          {[RETURN_STATUS.REQUESTED, RETURN_STATUS.UNDER_REVIEW, RETURN_STATUS.ADDITIONAL_INFO_REQUESTED, RETURN_STATUS.APPROVED, RETURN_STATUS.REJECTED, RETURN_STATUS.COMPLETED].map((s) => (
            <Link key={s} href={`/admin/returns?status=${s}`} className={`rounded-none px-3 py-1 hairline tabular-nums transition-colors ${status === s ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}>
              {s.replace(/_/g, ' ')} ({countOf(s)})
            </Link>
          ))}
        </div>
      </Toolbar>

      {requests.length === 0 ? (
        <EmptyState title="Queue clear" body={`No ${status.replace(/_/g, ' ').toLowerCase()} returns.`} />
      ) : (
        <div className="space-y-4">
          {requests.map((r) => {
            const decidable = [RETURN_STATUS.REQUESTED, RETURN_STATUS.UNDER_REVIEW, RETURN_STATUS.ADDITIONAL_INFO_REQUESTED].includes(r.status as never);
            const evidenceShare = r.items.reduce((a, it) => {
              const oi = orderItemById.get(it.orderItemId);
              return oi ? a + Math.round((oi.lineTotalPaisa * it.quantity) / Math.max(oi.quantity, 1)) : a;
            }, 0);
            return (
              <div key={r.id} className={`rounded-card hairline bg-black/70 p-5 ${focus === r.id ? 'ring-1 ring-white/40' : ''}`}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-white">
                      <span className="font-mono text-sm">{r.returnNo}</span>{' '}
                      <Badge tone="neutral">{r.reasonCode.replace(/_/g, ' ')}</Badge> <StatusPill status={r.status} />
                    </p>
                    <p className="mt-1 text-xs text-white/60">
                      Order <Link href={`/admin/orders/${r.order.id}`} className="text-white hover:underline">{r.order.orderNo}</Link> ·{' '}
                      <Link href={`/admin/customers/${r.order.userId}`} className="text-white hover:underline">{r.order.user.name}</Link> ·{' '}
                      vendor <Link href={`/admin/vendors/${r.vendorOrder.vendor.id}`} className="text-white hover:underline">{r.vendorOrder.vendor.storeName}</Link> ({r.vendorOrder.vendorOrderNo})
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="text-white/40">Refund if approved</p>
                    <p className="font-display tabular-nums text-white">{formatUSD(evidenceShare)}</p>
                  </div>
                </div>

                {r.description && <p className="mb-3 rounded-none bg-black p-3 text-sm text-white/60">{r.description}</p>}

                <div className="mb-3 flex flex-wrap gap-3 text-xs">
                  {r.items.map((it) => {
                    const oi = orderItemById.get(it.orderItemId);
                    if (!oi) return null;
                    return (
                      <span key={it.id} className="rounded bg-black px-2 py-1 text-white/60">
                        {oi.titleSnapshot} · {oi.variantLabel} × {it.quantity}
                      </span>
                    );
                  })}
                </div>

                {r.evidence.length > 0 && (
                  <div className="mb-4">
                    <p className="mb-2 text-xs font-bold uppercase tracking-widestst text-white/40">Evidence ({r.evidence.length})</p>
                    <div className="flex flex-wrap gap-2">
                      {r.evidence.map((e) => (
                        <DocViewer key={e.id} kind="return" id={e.id} fileName={`evidence-${e.id.slice(-6)}.${e.mime.split('/')[1] ?? 'bin'}`} mime={e.mime} />
                      ))}
                    </div>
                  </div>
                )}

                {r.adminNote && <p className="mb-3 text-xs text-white/40">Admin note: {r.adminNote}</p>}

                {decidable && (
                  <div className="flex flex-wrap gap-2">
                    <AdminActionForm action={`/api/admin/returns/${r.id}`} label="Approve return" variant="primary" payload={{ decision: 'APPROVE' }} modalTitle="Approve return?" confirmBody={`Refund ≈ $${Math.round(evidenceShare / 100).toLocaleString()} is recomputed server-side and the vendor ledger reversal posts now. COD refunds settle immediately; prepaid refunds complete once a bank transfer reference is recorded.`} fields={[{ kind: 'textarea', name: 'note', label: 'Note (optional)' }]} />
                    <AdminActionForm action={`/api/admin/returns/${r.id}`} label="Reject" danger payload={{ decision: 'REJECT' }} modalTitle="Reject return" fields={[{ kind: 'textarea', name: 'note', label: 'Reason (sent to customer)', required: true }]} />
                    <AdminActionForm action={`/api/admin/returns/${r.id}`} label="Request info" payload={{ decision: 'REQUEST_INFO' }} modalTitle="Request more information" fields={[{ kind: 'textarea', name: 'note', label: 'What additional info is needed', required: true }]} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-6 text-xs text-white/40">Policy window: see Settings → Returns. Refund completion is handled on the Refunds desk.</p>
    </div>
  );
}
