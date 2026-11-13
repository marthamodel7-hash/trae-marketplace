import { beforeEach, describe, expect, it } from 'vitest';
import { LEDGER_TYPE, PAYOUT_STATUS } from '../enums';
import { postLedger, vendorBalanceSummary } from '../finance-engine';
import { authorizePayout, completePayout, rejectPayout, requestPayout } from '../services/payout';
import { makeAdmin, makeVendor, prisma, wipe } from './fixtures';

async function fundedVendor(salePaisa = 100_000, commissionPaisa = 10_000) {
  const { user, profile } = await makeVendor();
  await postLedger(prisma, { vendorId: profile.id, entryType: LEDGER_TYPE.SALE, amountPaisa: salePaisa, description: 'sale' });
  await postLedger(prisma, { vendorId: profile.id, entryType: LEDGER_TYPE.COMMISSION, amountPaisa: -commissionPaisa, description: 'commission' });
  return { user, profile };
}

/** Force both operations into the race using real PostgreSQL locks, not timing sleeps. */
async function racePayoutWrites<T>(operations: (() => Promise<T>)[]): Promise<PromiseSettledResult<T>[]> {
  let results: Promise<PromiseSettledResult<T>[]> | undefined;
  try {
    await prisma.$transaction(async (tx) => {
      // Reads remain possible, but INSERT/UPDATE must wait until this transaction ends.
      await tx.$executeRaw`LOCK TABLE "PayoutRequest" IN SHARE MODE`;
      const [{ pid }] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      results = Promise.allSettled(operations.map((operation) => operation()));

      await expect.poll(async () => {
        // Before the fix both writes wait on us. With vendor locking, the second
        // operation waits on the first, which waits on us. Include that chain.
        const [{ count }] = await tx.$queryRaw<{ count: number }[]>`
          WITH RECURSIVE blocked(pid) AS (
            SELECT DISTINCT pid FROM pg_locks
            WHERE NOT granted AND ${pid} = ANY(pg_blocking_pids(pid))
            UNION
            SELECT locks.pid FROM pg_locks AS locks
            JOIN blocked ON blocked.pid = ANY(pg_blocking_pids(locks.pid))
            WHERE NOT locks.granted
          )
          SELECT COUNT(*)::int AS count FROM blocked
        `;
        return count;
      }, { timeout: 2_000, interval: 10 }).toBe(operations.length);
    });
    if (!results) throw new Error('Concurrent payout operations did not start.');
    return await results;
  } finally {
    // Even a failed barrier must release its locks and drain operations before wipe().
    await results;
  }
}

describe('payout lifecycle', () => {
  beforeEach(wipe);

  it('cannot request more than the eligible balance (recomputed server-side)', async () => {
    const { user, profile } = await fundedVendor(100_000, 10_000); // eligible 90_000
    await expect(requestPayout(user.id, 90_001)).rejects.toMatchObject({ status: 422, code: 'EXCEEDS_ELIGIBLE' });
    await expect(requestPayout(user.id, 0)).rejects.toMatchObject({ status: 422 });
    await expect(requestPayout(user.id, 45_000.5)).rejects.toMatchObject({ status: 422 });

    const admin = await makeAdmin(); // must exist BEFORE the request so notifyAdmins has a recipient
    const payout = await requestPayout(user.id, 90_000);
    expect(payout.status).toBe(PAYOUT_STATUS.REQUESTED);

    // the open request reserves the balance — no double-dip
    await expect(requestPayout(user.id, 1)).rejects.toMatchObject({ status: 422 });

    // entries still inside the settlement window are not eligible
    const held = await makeVendor();
    await postLedger(prisma, {
      vendorId: held.profile.id,
      entryType: LEDGER_TYPE.SALE,
      amountPaisa: 60_000,
      description: 'recent sale',
      settleEligibleAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    await expect(requestPayout(held.user.id, 1)).rejects.toMatchObject({ status: 422 });
    expect((await vendorBalanceSummary(prisma, held.profile.id)).eligiblePaisa).toBe(0);

    await expect(
      prisma.notification.findFirst({ where: { userId: admin.id, type: 'PAYOUT_REQUESTED' } }),
    ).resolves.toBeTruthy();
    void profile;
  });

  it('reserves eligible funds only once when concurrent requests together exceed the balance', async () => {
    const { user, profile } = await fundedVendor(100_000, 10_000);
    const admin = await makeAdmin();

    const results = await racePayoutWrites([
      () => requestPayout(user.id, 60_000),
      () => requestPayout(user.id, 60_000),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toMatchObject([
      { reason: { status: 422, code: 'EXCEEDS_ELIGIBLE' } },
    ]);

    const payouts = await prisma.payoutRequest.findMany({ where: { vendorId: profile.id } });
    expect(payouts).toHaveLength(1);
    expect(payouts[0]).toMatchObject({ amountPaisa: 60_000, status: PAYOUT_STATUS.REQUESTED });
    expect(await vendorBalanceSummary(prisma, profile.id)).toMatchObject({
      netPaisa: 90_000, pendingPayoutRequestedPaisa: 60_000, eligiblePaisa: 30_000, paidOutPaisa: 0,
    });
    const audits = await prisma.auditLog.findMany({ where: { actorId: user.id, action: 'PAYOUT_REQUESTED' } });
    expect(audits).toHaveLength(1);
    expect(audits[0].entityId).toBe(payouts[0].id);
    expect(JSON.parse(audits[0].meta!)).toEqual({ amountPaisa: 60_000, eligibleAtRequest: 90_000 });
    for (const userId of [user.id, admin.id]) {
      expect(await prisma.notification.count({ where: { userId, type: 'PAYOUT_REQUESTED' } })).toBe(1);
    }
  });

  it('debits and notifies only once for concurrent and repeated completion', async () => {
    const { user, profile } = await fundedVendor(90_000, 0);
    const admin = await makeAdmin();
    const payout = await requestPayout(user.id, 90_000);
    await authorizePayout(admin.id, payout.id);

    const results = await racePayoutWrites([
      () => completePayout(admin.id, payout.id, 'ACH-FIRST-1111'),
      () => completePayout(admin.id, payout.id, 'ACH-SECOND-2222'),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toMatchObject([
      { reason: { status: 422, code: 'ILLEGAL_STATE' } },
    ]);
    const completed = await prisma.payoutRequest.findUniqueOrThrow({ where: { id: payout.id } });
    expect(completed.status).toBe(PAYOUT_STATUS.COMPLETED);
    expect(completed.bankReference).toBe(results[0].status === 'fulfilled' ? 'ACH-FIRST-1111' : 'ACH-SECOND-2222');

    await expect(completePayout(admin.id, payout.id, 'ACH-RETRY-3333')).rejects.toMatchObject({
      status: 422, code: 'ILLEGAL_STATE',
    });
    expect(await prisma.payoutRequest.findUniqueOrThrow({ where: { id: payout.id } })).toEqual(completed);
    const debits = await prisma.ledgerEntry.findMany({ where: { payoutRequestId: payout.id } });
    expect(debits).toHaveLength(1);
    expect(debits[0]).toMatchObject({ entryType: LEDGER_TYPE.PAYOUT, amountPaisa: -90_000, reference: completed.bankReference });
    expect(await vendorBalanceSummary(prisma, profile.id)).toMatchObject({
      netPaisa: 0, eligiblePaisa: 0, pendingPayoutRequestedPaisa: 0, paidOutPaisa: 90_000,
    });
    await expect(requestPayout(user.id, 1)).rejects.toMatchObject({ status: 422, code: 'EXCEEDS_ELIGIBLE' });
    expect(await prisma.notification.count({ where: { userId: user.id, type: 'PAYOUT_COMPLETED' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { entityId: payout.id, action: 'PAYOUT_COMPLETED' } })).toBe(1);
  });

  it('REQUESTED → APPROVED → COMPLETED posts the PAYOUT debit and requires a bank reference', async () => {
    const { user, profile } = await fundedVendor(90_000, 0);
    const admin = await makeAdmin();
    const payout = await requestPayout(user.id, 90_000);

    // ordering is enforced
    await expect(completePayout(admin.id, payout.id, 'ACH-1')).rejects.toMatchObject({ status: 422 });

    // non-admin cannot authorize
    await expect(authorizePayout(user.id, payout.id)).rejects.toMatchObject({ status: 403 });

    await authorizePayout(admin.id, payout.id);
    expect((await prisma.payoutRequest.findUniqueOrThrow({ where: { id: payout.id } })).status).toBe(PAYOUT_STATUS.APPROVED);
    await expect(
      prisma.notification.findFirst({ where: { userId: user.id, type: 'PAYOUT_APPROVED' } }),
    ).resolves.toBeTruthy();
    await expect(authorizePayout(admin.id, payout.id)).rejects.toMatchObject({ status: 422 });

    // completion refuses without a recorded bank transfer reference
    await expect(completePayout(admin.id, payout.id, '')).rejects.toMatchObject({
      status: 400,
      message: 'payout cannot be completed without a recorded bank transfer reference',
    });
    await expect(completePayout(admin.id, payout.id, '   ')).rejects.toMatchObject({ status: 400 });

    await completePayout(admin.id, payout.id, 'ACH-TRX-556677');
    const done = await prisma.payoutRequest.findUniqueOrThrow({ where: { id: payout.id } });
    expect(done.status).toBe(PAYOUT_STATUS.COMPLETED);
    expect(done.bankReference).toBe('ACH-TRX-556677');

    const debit = await prisma.ledgerEntry.findFirstOrThrow({ where: { payoutRequestId: payout.id } });
    expect(debit.entryType).toBe(LEDGER_TYPE.PAYOUT);
    expect(debit.amountPaisa).toBe(-90_000);
    expect(debit.direction).toBe('DEBIT');
    expect(debit.settled).toBe(true);

    const summary = await vendorBalanceSummary(prisma, profile.id);
    expect(summary.paidOutPaisa).toBe(90_000);
    expect(summary.netPaisa).toBe(0);
    expect(summary.eligiblePaisa).toBe(0);

    // vendor is notified with a MASKED reference only
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: user.id, type: 'PAYOUT_COMPLETED' } });
    expect(note.body).toContain('••••6677');
    expect(note.body).not.toContain('ACH-TRX-556677');
  });

  it('rejectPayout closes REQUESTED requests and notifies the vendor', async () => {
    const { user } = await fundedVendor(30_000, 0);
    const admin = await makeAdmin();
    const payout = await requestPayout(user.id, 30_000);
    await rejectPayout(admin.id, payout.id, 'bank details mismatch');
    const p = await prisma.payoutRequest.findUniqueOrThrow({ where: { id: payout.id } });
    expect(p.status).toBe(PAYOUT_STATUS.REJECTED);
    expect(p.note).toBe('bank details mismatch');
    await expect(
      prisma.notification.findFirst({ where: { userId: user.id, type: 'PAYOUT_REJECTED' } }),
    ).resolves.toBeTruthy();
    await expect(rejectPayout(admin.id, payout.id)).rejects.toMatchObject({ status: 422 });
  });
});
