import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyBps } from '../money';
import { LEDGER_TYPE } from '../enums';
import { postLedger, resolveCommissionBps, vendorBalanceSummary } from '../finance-engine';
import { makeVendor, prisma, setSettingRaw, wipe } from './fixtures';

describe('applyBps — integer paisa, never floats', () => {
  it('rounds DOWN to whole paisa', () => {
    expect(applyBps(12345, 1050)).toBe(1296); // 1296.225 → 1296
    expect(applyBps(9999, 10000)).toBe(9999);
    expect(applyBps(1, 5000)).toBe(0);
  });
  it('handles zero and full rates', () => {
    expect(applyBps(500000, 0)).toBe(0);
    expect(applyBps(250000, 10000)).toBe(250000);
    expect(applyBps(100000, 1000)).toBe(10000); // 10%
  });
  it('always returns integers', () => {
    for (const amount of [1, 999, 333333, 7777777]) {
      for (const bps of [1, 1050, 2001]) {
        expect(Number.isInteger(applyBps(amount, bps))).toBe(true);
      }
    }
  });
});

describe('resolveCommissionBps', () => {
  beforeAll(wipe);
  beforeEach(wipe);

  it('vendor-specific override wins over platform rule', async () => {
    await prisma.commissionRule.create({ data: { scope: 'PLATFORM', rateBps: 900, active: true } });
    const { profile } = await makeVendor({ commissionBps: 1250 });
    expect(await resolveCommissionBps(prisma, { commissionBps: profile.commissionBps })).toBe(1250);
  });

  it('falls back to active platform rule', async () => {
    await prisma.commissionRule.create({ data: { scope: 'PLATFORM', rateBps: 900, active: true } });
    expect(await resolveCommissionBps(prisma, { commissionBps: null })).toBe(900);
  });

  it('falls back to the settings default (1000 bps) when no rule exists', async () => {
    expect(await resolveCommissionBps(prisma, { commissionBps: null })).toBe(1000);
  });

  it('respects an explicit setting override', async () => {
    await setSettingRaw('commission.default.bps', 750);
    expect(await resolveCommissionBps(prisma, { commissionBps: null })).toBe(750);
  });
});

describe('vendorBalanceSummary — derived from the ledger only', () => {
  beforeAll(wipe);
  beforeEach(wipe);

  it('sale − commission − refund + reversals − payouts', async () => {
    const { profile } = await makeVendor();
    const v = profile.id;
    // Rs 1,000 sale @10% commission, then a Rs 200 refund with Rs 20 commission credited back.
    await postLedger(prisma, { vendorId: v, entryType: LEDGER_TYPE.SALE, amountPaisa: 100_000, description: 'sale' });
    await postLedger(prisma, { vendorId: v, entryType: LEDGER_TYPE.COMMISSION, amountPaisa: -8_000, description: 'commission' });
    await postLedger(prisma, { vendorId: v, entryType: LEDGER_TYPE.REFUND, amountPaisa: -20_000, description: 'refund' });
    await postLedger(prisma, { vendorId: v, entryType: LEDGER_TYPE.COMMISSION, amountPaisa: 2_000, description: 'commission reversal' });
    await postLedger(prisma, { vendorId: v, entryType: LEDGER_TYPE.PAYOUT, amountPaisa: -50_000, description: 'payout', settled: true });

    const s = await vendorBalanceSummary(prisma, v);
    expect(s.grossSalesPaisa).toBe(100_000);
    expect(s.commissionPaisa).toBe(6_000); // 8000 charged − 2000 reversed
    expect(s.refundsPaisa).toBe(20_000);
    expect(s.paidOutPaisa).toBe(50_000);
    expect(s.netPaisa).toBe(24_000); // 100000 − 6000 − 20000 − 50000
    expect(s.eligiblePaisa).toBe(24_000);
  });

  it('entries inside the settlement window count toward net but NOT eligible', async () => {
    const { profile } = await makeVendor();
    await postLedger(prisma, {
      vendorId: profile.id,
      entryType: LEDGER_TYPE.SALE,
      amountPaisa: 50_000,
      description: 'future settlement',
      settleEligibleAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    const s = await vendorBalanceSummary(prisma, profile.id);
    expect(s.netPaisa).toBe(50_000);
    expect(s.eligiblePaisa).toBe(0);
  });

  it('open payout requests reserve the eligible balance', async () => {
    const { profile } = await makeVendor();
    await postLedger(prisma, { vendorId: profile.id, entryType: LEDGER_TYPE.SALE, amountPaisa: 90_000, description: 'sale' });
    await prisma.payoutRequest.create({ data: { vendorId: profile.id, amountPaisa: 40_000, status: 'REQUESTED' } });
    const s = await vendorBalanceSummary(prisma, profile.id);
    expect(s.pendingPayoutRequestedPaisa).toBe(40_000);
    expect(s.eligiblePaisa).toBe(50_000);
  });
});
