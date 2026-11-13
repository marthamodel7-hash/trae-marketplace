import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatUSD } from '@/lib/money';
import { vendorBalanceSummary } from '@/lib/finance-engine';
import { PAYOUT_STATUS } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr } from '@/components/ui/table';
import { AdminActionForm } from '../_components/action-form';

export const dynamic = 'force-dynamic';

export default async function PayoutsPage() {
  await requireAdminPage();

  const [requested, history] = await Promise.all([
    prisma.payoutRequest.findMany({
      where: { status: { in: [PAYOUT_STATUS.REQUESTED, PAYOUT_STATUS.APPROVED] } },
      include: { vendor: { select: { id: true, storeName: true, slug: true, iban: true, bankName: true, bankAccountTitle: true, user: { select: { id: true } } } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.payoutRequest.findMany({
      where: { status: { in: [PAYOUT_STATUS.COMPLETED, PAYOUT_STATUS.REJECTED, PAYOUT_STATUS.CANCELLED] } },
      include: { vendor: { select: { id: true, storeName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
  ]);

  const balances = new Map(
    await Promise.all(
      [...new Set(requested.map((r) => r.vendorId))].map(async (id) => [id, await vendorBalanceSummary(prisma, id)] as const),
    ),
  );

  const ledgerByVendor = new Map<string, { id: string; createdAt: Date; entryType: string; amountPaisa: number }[]>();
  const ledgerRows = await prisma.ledgerEntry.findMany({
    where: { vendorId: { in: [...balances.keys()] } },
    orderBy: { createdAt: 'desc' },
  });
  for (const e of ledgerRows) {
    const arr = ledgerByVendor.get(e.vendorId) ?? [];
    if (arr.length < 8) {
      arr.push(e);
      ledgerByVendor.set(e.vendorId, arr);
    }
  }

  return (
    <div>
      <PageHeader title="Payouts" body="Vendor settlement requests. Completing a payout requires a real bank reference — the backend refuses without one and posts the ledger debit." />

      <section className="mb-8">
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">Open queue ({requested.length})</p>
        {requested.length === 0 ? (
          <EmptyState title="No pending payouts" />
        ) : (
          <div className="space-y-4">
            {requested.map((p) => {
              const bal = balances.get(p.vendorId);
              return (
                <div key={p.id} className="rounded-card hairline bg-black/70 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-white">
                        <Link href={`/admin/vendors/${p.vendor.id}`} className="hover:underline">{p.vendor.storeName}</Link>{' '}
                        <span className="text-xs text-white/40">requested {p.createdAt.toISOString().slice(0, 10)}</span>
                      </p>
                      <p className="text-xs text-white/60">To: {p.vendor.bankAccountTitle ?? '—'} · {p.vendor.bankName ?? '—'} · <span className="font-mono">Bank acct on file (encrypted)</span></p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-lg uppercase tracking-tight text-white tabular-nums text-white">{formatUSD(p.amountPaisa)}</p>
                      <StatusPill status={p.status} />
                    </div>
                  </div>

                  {bal && (
                    <div className="mb-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      <div className="rounded-none bg-black p-2.5"><p className="text-white/40">Net balance</p><p className="tabular-nums text-white">{formatUSD(bal.netPaisa)}</p></div>
                      <div className="rounded-none bg-black p-2.5"><p className="text-white/40">Eligible (settled window)</p><p className="tabular-nums text-success">{formatUSD(bal.eligiblePaisa)}</p></div>
                      <div className="rounded-none bg-black p-2.5"><p className="text-white/40">Other open requests</p><p className="tabular-nums text-white">{formatUSD(bal.pendingPayoutRequestedPaisa)}</p></div>
                      <div className="rounded-none bg-black p-2.5"><p className="text-white/40">Already paid out</p><p className="tabular-nums text-white">{formatUSD(bal.paidOutPaisa)}</p></div>
                    </div>
                  )}
                  {p.amountPaisa > (bal?.eligiblePaisa ?? 0) + p.amountPaisa && (
                    <p className="mb-3 text-xs text-warning">Requested exceeds eligible balance after counting this request — double-check before approving.</p>
                  )}

                  <details className="mb-4 text-xs">
                    <summary className="cursor-pointer text-white">Ledger preview (latest 8 entries)</summary>
                    <div className="mt-2 space-y-1">
                      {(ledgerByVendor.get(p.vendorId) ?? []).map((e) => (
                        <div key={e.id} className="flex justify-between gap-4 border-b border-white/5 py-1">
                          <span className="text-white/40">{e.createdAt.toISOString().slice(0, 10)} · {e.entryType}</span>
                          <span className={e.amountPaisa >= 0 ? 'tabular-nums text-success' : 'tabular-nums text-danger'}>{formatUSD(e.amountPaisa)}</span>
                        </div>
                      ))}
                    </div>
                  </details>

                  <div className="flex flex-wrap gap-2">
                    {p.status === PAYOUT_STATUS.REQUESTED ? (
                      <>
                        <AdminActionForm action={`/api/admin/payouts/${p.id}`} label="Authorize" variant="primary" payload={{ action: 'AUTHORIZE' }} confirmBody="Approves the request for payment. No money moves and no ledger debit yet — only COMPLETE posts the PAYOUT debit." modalTitle="Authorize payout?" />
                        <AdminActionForm action={`/api/admin/payouts/${p.id}`} label="Reject" danger payload={{ action: 'REJECT' }} modalTitle="Reject payout" fields={[{ kind: 'textarea', name: 'reason', label: 'Reason (sent to vendor)', required: true }]} />
                      </>
                    ) : (
                      <AdminActionForm
                        action={`/api/admin/payouts/${p.id}`}
                        label="Mark completed"
                        variant="primary"
                        payload={{ action: 'COMPLETE' }}
                        modalTitle="Complete payout"
                        fields={[{ kind: 'text', name: 'bankReference', label: 'Bank / transfer reference', required: true, hint: 'Mandatory — the backend refuses completion without it' }]}
                        confirmBody="Posts the PAYOUT debit to the vendor ledger and notifies them. Only after the bank transfer actually happened."
                      />
                    )}
                    <Link href={`/admin/finance?vendorId=${p.vendorId}`} className="self-center text-xs text-white hover:underline">Full ledger →</Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <p className="mb-3 text-xs font-bold uppercase tracking-widestst text-white/40">History</p>
        {history.length === 0 ? (
          <p className="text-sm text-white/60">No completed/rejected payouts yet.</p>
        ) : (
          <Table head={['Vendor', 'Amount', 'Status', 'Bank reference', 'Requested', 'Decided / completed']}>
            {history.map((p) => (
              <Tr key={p.id}>
                <Td><Link href={`/admin/vendors/${p.vendor.id}`} className="text-white hover:underline">{p.vendor.storeName}</Link></Td>
                <Td className="tabular-nums">{formatUSD(p.amountPaisa)}</Td>
                <Td><StatusPill status={p.status} /></Td>
                <Td className="font-mono text-xs">{p.bankReference ?? '—'}</Td>
                <Td className="text-xs tabular-nums">{p.createdAt.toISOString().slice(0, 10)}</Td>
                <Td className="text-xs tabular-nums">{(p.completedAt ?? p.decidedAt)?.toISOString().slice(0, 10) ?? '—'}</Td>
              </Tr>
            ))}
          </Table>
        )}
      </section>
    </div>
  );
}
