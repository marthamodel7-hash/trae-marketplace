import { beforeEach, describe, expect, it } from 'vitest';
import { FULFILLMENT_STATUS, LEDGER_TYPE, PAYMENT_METHOD } from '../enums';
import { applyBps } from '../money';
import { recordCollection, reconcile } from '../services/cod';
import { advanceShipment, bookShipment, markVendorOrderStatus } from '../services/fulfillment';
import { makeAdmin, makeOrder, makeVendor, prisma, seedCourier, wipe } from './fixtures';

async function deliveredCodShipment(itemsPaisa: number, shippingPaisa: number) {
  const { user, profile } = await makeVendor();
  const order = await makeOrder({
    lines: [{ qty: 1, unitPaisa: itemsPaisa, vendorProfileId: profile.id }],
    paymentMethod: PAYMENT_METHOD.COD,
    shippingPaisa,
  });
  await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.PACKED);
  await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.READY_FOR_DISPATCH);
  const shipment = await bookShipment(user.id, order.vendorOrder.id, 'SANDBOX', 'standard', 400);
  await advanceShipment(shipment.id, 'PICKED_UP');
  await advanceShipment(shipment.id, 'IN_TRANSIT');
  await advanceShipment(shipment.id, 'OUT_FOR_DELIVERY');
  await advanceShipment(shipment.id, 'DELIVERED');
  const cod = await prisma.codCollection.findUniqueOrThrow({ where: { shipmentId: shipment.id } });
  return { user, profile, order, shipment, cod };
}

describe('cod.recordCollection', () => {
  beforeEach(async () => {
    await wipe();
    await seedCourier();
  });

  it('only the assigned courier, only for DELIVERED shipments, never twice', async () => {
    const f = await deliveredCodShipment(60_000, 24_900);
    await expect(recordCollection('OTHER_COURIER', f.shipment.id, 84_900, 0)).rejects.toMatchObject({ status: 403 });
    await expect(recordCollection('SANDBOX', f.shipment.id, 90_000, 0)).rejects.toMatchObject({ status: 422 }); // over the due

    const done = await recordCollection('SANDBOX', f.shipment.id, 84_900, 2_000);
    expect(done.status).toBe('REMITTED');
    expect(done.netRemittedPaisa).toBe(82_900);
    await expect(recordCollection('SANDBOX', f.shipment.id, 84_900, 0)).rejects.toMatchObject({ status: 422 });

    // order-level payment reflects cash collected
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: f.order.order.id } });
    expect(payment.status).toBe('COLLECTED');
    const master = await prisma.order.findUniqueOrThrow({ where: { id: f.order.order.id } });
    expect(master.paymentStatus).toBe('COLLECTED');
  });

  it('short collection → COLLECTED + admin warned about the shortfall', async () => {
    const admin = await makeAdmin();
    const f = await deliveredCodShipment(50_000, 0);
    const done = await recordCollection('SANDBOX', f.shipment.id, 45_000, 500);
    expect(done.status).toBe('COLLECTED'); // short
    expect(done.netRemittedPaisa).toBe(44_500);
    const note = await prisma.notification.findFirst({ where: { userId: admin.id, type: 'COD_SHORT' } });
    expect(note?.body).toMatch(/short/i);
  });

  it('delivery itself does not post revenue for COD until reconciliation', async () => {
    const f = await deliveredCodShipment(40_000, 0);
    const entries = await prisma.ledgerEntry.findMany({ where: { vendorOrderId: f.order.vendorOrder.id } });
    expect(entries).toHaveLength(0);
  });
});

describe('cod.reconcile', () => {
  beforeEach(async () => {
    await wipe();
    await seedCourier();
  });

  it('marks RECONCILED, flips payment, and posts the deferred SALE+COMMISSION', async () => {
    const admin = await makeAdmin();
    const f = await deliveredCodShipment(60_000, 24_900); // due 84900
    await recordCollection('SANDBOX', f.shipment.id, 84_900, 1_900); // net 83000

    const recon = await reconcile(admin.id, [f.cod.id], 83_000, 83_000, 'Nov batch');
    expect(recon.status).toBe('BALANCED');
    expect(recon.variancePaisa).toBe(0);
    expect(recon.expectedPaisa).toBe(83_000);
    expect({ posted: recon.posted, skipped: recon.skipped }).toEqual({ posted: 1, skipped: 0 });

    const cod = await prisma.codCollection.findUniqueOrThrow({ where: { id: f.cod.id } });
    expect(cod.status).toBe('RECONCILED');
    expect(cod.reconciliationId).toBe(recon.id);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: f.order.order.id } });
    expect(payment.status).toBe('RECONCILED');

    // the deferred revenue posting finally happens — and is exactly the delivery math
    const entries = await prisma.ledgerEntry.findMany({ where: { vendorOrderId: f.order.vendorOrder.id } });
    const sale = entries.find((e) => e.entryType === LEDGER_TYPE.SALE);
    const comm = entries.find((e) => e.entryType === LEDGER_TYPE.COMMISSION);
    expect(sale?.amountPaisa).toBe(60_000); // commission excludes shipping by default
    expect(comm?.amountPaisa).toBe(-applyBps(60_000, 1000));
    expect(sale?.settleEligibleAt).toBeInstanceOf(Date);

    // cannot reconcile twice; posting stays idempotent
    await expect(reconcile(admin.id, [f.cod.id], 83_000, 83_000)).rejects.toMatchObject({ status: 422 });
  });

  it('recomputes expected server-side and DISPUTES a shortfall with admin notification', async () => {
    const admin = await makeAdmin();
    const f = await deliveredCodShipment(50_000, 0);
    await recordCollection('SANDBOX', f.shipment.id, 50_000, 0);

    // caller lies about the expected amount; cash received is 5000 short
    const recon = await reconcile(admin.id, [f.cod.id], 999_999, 45_000);
    expect(recon.expectedPaisa).toBe(50_000); // server recomputed, client ignored
    expect(recon.variancePaisa).toBe(5_000);
    expect(recon.status).toBe('DISPUTED');
    expect(recon.posted).toBe(1); // delivery is real — vendor revenue still posts
    await expect(
      prisma.notification.findFirst({ where: { userId: admin.id, type: 'COD_DISPUTED' } }),
    ).resolves.toBeTruthy();
  });

  it('rejects empty batches and collections that were never collected', async () => {
    const admin = await makeAdmin();
    await expect(reconcile(admin.id, [], 0, 0)).rejects.toMatchObject({ status: 422 });

    const f = await deliveredCodShipment(10_000, 0); // collection still AWAITING
    await expect(reconcile(admin.id, [f.cod.id], 10_000, 10_000)).rejects.toMatchObject({ status: 422 });
    // and non-admins cannot reconcile at all
    const notAdmin = await makeVendor();
    await expect(reconcile(notAdmin.user.id, [f.cod.id], 10_000, 10_000)).rejects.toMatchObject({ status: 403 });
  });

  it('COD_FAILED: failed delivery leaves the collection AWAITING and blocks collection reporting', async () => {
    const { user, profile, order } = await (async () => {
      const v = await makeVendor();
      const o = await makeOrder({
        lines: [{ qty: 1, unitPaisa: 30_000, vendorProfileId: v.profile.id }],
        paymentMethod: PAYMENT_METHOD.COD,
        shippingPaisa: 24_900,
      });
      return { user: v.user, profile: v.profile, order: o };
    })();
    await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.PACKED);
    await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.READY_FOR_DISPATCH);
    const shipment = await bookShipment(user.id, order.vendorOrder.id, 'SANDBOX', 'standard', 400);
    await advanceShipment(shipment.id, 'PICKED_UP');
    await advanceShipment(shipment.id, 'IN_TRANSIT');
    await advanceShipment(shipment.id, 'OUT_FOR_DELIVERY');
    await advanceShipment(shipment.id, 'FAILED_DELIVERY', 'Refused', 'recipient refused parcel');

    const cod = await prisma.codCollection.findUniqueOrThrow({ where: { shipmentId: shipment.id } });
    expect(cod.status).toBe('AWAITING');
    await expect(recordCollection('SANDBOX', shipment.id, 54_900, 0)).rejects.toMatchObject({ status: 422 });
    await expect(prisma.ledgerEntry.count({ where: { vendorOrderId: order.vendorOrder.id } })).resolves.toBe(0);
    void profile;
  });
});
