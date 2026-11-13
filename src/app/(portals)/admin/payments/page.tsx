import Link from 'next/link';
import type { Prisma } from '@prisma/client';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { PAYMENT_METHOD, PAYMENT_STATUS } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, Badge, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr, Toolbar } from '@/components/ui/table';
import { AdminActionForm } from '../_components/action-form';
import { DocViewer } from '../_components/doc-viewer';
import { collectSearchParams, intParam, pager, strParam } from '../_lib/queries';

export const dynamic = 'force-dynamic';

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const sp = collectSearchParams(await searchParams);
  const status = strParam(sp, 'status') || PAYMENT_STATUS.AWAITING_VERIFICATION;
  const method = strParam(sp, 'method');
  const page = intParam(sp, 'page');
  const focus = strParam(sp, 'focus');

  const where: Prisma.PaymentWhereInput = {
    ...(status ? { status } : {}),
    ...(method ? { method } : {}),
  };

  const [total, payments] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      include: {
        order: { include: { user: { select: { email: true, name: true } } } },
        attempts: { select: { provider: true, outcome: true } },
      },
      orderBy: { createdAt: 'asc' },
      skip: (page - 1) * 25,
      take: 25,
    }),
  ]);
  const paged = pager(total, page);

  return (
    <div>
      <PageHeader title="Payments" body="Manual verification queues. Bank-transfer proofs are checked against instructions; sandbox card rows are NOT real money and stay labeled." />
      <Toolbar>
        <div className="flex gap-2 text-xs">
          {[PAYMENT_STATUS.AWAITING_VERIFICATION, 'VERIFIED', 'REJECTED', ''].map((s) => (
            <Link key={s || 'all'} href={`/admin/payments${s ? `?status=${s}` : '?status='}`} className={`rounded-none px-3 py-1 hairline transition-colors ${status === s ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white'}`}>
              {s ? s.replace(/_/g, ' ') : 'All'}
            </Link>
          ))}
        </div>
        <form className="ml-auto" method="get">
          <input type="hidden" name="status" value={status} />
          <select name="method" defaultValue={method} className="rounded-none bg-black hairline px-3 py-2 text-sm text-white focus:outline-none">
            <option value="">All methods</option>
            {Object.values(PAYMENT_METHOD).map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
          </select>
        </form>
      </Toolbar>

      {status === PAYMENT_STATUS.AWAITING_VERIFICATION && payments.length > 0 && (
        <p className="mb-4 rounded-none bg-warning/10 px-4 py-2.5 text-xs text-warning">
          Verify only after matching the customer reference against the bank statement. Rejecting returns the payment to the customer for resubmission.
        </p>
      )}

      {payments.length === 0 ? (
        <EmptyState title="Queue is empty" body="No payments awaiting action with these filters." />
      ) : (
        <Table head={['Order', 'Customer', 'Method', 'Amount', 'Reference', 'Proof', 'Status', 'Actions']}>
          {payments.map((pm) => {
            const sandbox = pm.method === PAYMENT_METHOD.CARD || pm.attempts.some((a) => a.provider.startsWith('SANDBOX'));
            const isBank = pm.method === PAYMENT_METHOD.BANK_TRANSFER;
            return (
              <Tr key={pm.id} className={focus === pm.id ? 'bg-white/[0.06]' : undefined}>
                <Td>
                  <Link href={`/admin/orders/${pm.orderId}`} className="font-mono text-sm text-white hover:underline">{pm.order.orderNo}</Link>
                </Td>
                <Td>
                  <div className="text-sm text-white">{pm.order.user.name}</div>
                  <div className="text-xs text-white/40">{pm.order.user.email}</div>
                </Td>
                <Td>
                  <span className="text-xs">{pm.method.replace('_', ' ')}</span>
                  {sandbox && <Badge tone="warning" className="ml-2">SANDBOX</Badge>}
                </Td>
                <Td className="tabular-nums">{formatUSD(pm.amountPaisa)}</Td>
                <Td className="max-w-40 truncate font-mono text-xs">{pm.reference ?? '—'}</Td>
                <Td>{pm.proofKey ? <DocViewer kind="payment" id={pm.id} fileName={`proof-${pm.order.orderNo}`} mime="image/png" /> : <span className="text-xs text-white/40">{sandbox ? 'gateway (sandbox)' : 'none'}</span>}</Td>
                <Td><StatusPill status={pm.status} /></Td>
                <Td>
                  {pm.status === PAYMENT_STATUS.AWAITING_VERIFICATION && (
                    <div className="flex flex-wrap gap-2">
                      <AdminActionForm
                        action={`/api/admin/payments/${pm.id}`}
                        label="Verify"
                        variant="primary"
                        payload={{ decision: 'VERIFY' }}
                        modalTitle={sandbox ? 'Verify SANDBOX payment?' : 'Verify payment'}
                        confirmBody={sandbox ? '⚠ This is a SANDBOX card row — no real money moved. Verifying records sandbox:true in metadata and confirms the order as if paid.' : 'Confirms the order, marks it PAID and notifies the customer.'}
                      />
                      <AdminActionForm action={`/api/admin/payments/${pm.id}`} label="Reject" danger payload={{ decision: 'REJECT' }} modalTitle="Reject payment" fields={[{ kind: 'textarea', name: 'reason', label: 'Reason (sent to customer; they can resubmit)', required: true }]} />
                    </div>
                  )}
                  {pm.status === 'REJECTED' && pm.rejectionReason && <span className="text-xs text-danger">{pm.rejectionReason}</span>}
                </Td>
              </Tr>
            );
          })}
        </Table>
      )}

      {paged.pages > 1 && (
        <div className="mt-4 flex items-center gap-3 text-sm text-white/60">
          <span>Page {paged.page} / {paged.pages} · {total}</span>
          {paged.page > 1 && <Link href={`/admin/payments?${new URLSearchParams({ ...sp, page: String(paged.page - 1) })}`} className="text-white hover:underline">← Prev</Link>}
          {paged.page < paged.pages && <Link href={`/admin/payments?${new URLSearchParams({ ...sp, page: String(paged.page + 1) })}`} className="text-white hover:underline">Next →</Link>}
        </div>
      )}
      <p className="mt-4 text-xs text-white/40">COD payments are reconciled in the COD desk, not here. Card gateway is sandbox-only until onboarding completes.</p>
    </div>
  );
}
