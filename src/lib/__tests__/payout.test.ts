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

  it('REQUESTED → APPROVED → COMPLETED posts the PAYOUT debit and requires a bank reference', async () => {
    const { user, profile } = await fundedVendor(90_000, 0);
    const admin = await makeAdmin();
    const payout = await requestPayout(user.id, 90_000);

    // ordering is enforced
    await expect(completePayout(admin.id, payout.id, 'HBL-1')).rejects.toMatchObject({ status: 422 });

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

    await completePayout(admin.id, payout.id, 'HBL-TRX-556677');
    const done = await prisma.payoutRequest.findUniqueOrThrow({ where: { id: payout.id } });
    expect(done.status).toBe(PAYOUT_STATUS.COMPLETED);
    expect(done.bankReference).toBe('HBL-TRX-556677');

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
    expect(note.body).not.toContain('HBL-TRX-556677');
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
