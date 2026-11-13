import { beforeEach, describe, expect, it } from 'vitest';
import { FULFILLMENT_STATUS, LEDGER_TYPE, PAYMENT_METHOD } from '../enums';
import { applyBps } from '../money';
import { recordDeliveredSubOrder } from '../finance-engine';
import { advanceShipment, bookShipment, markVendorOrderStatus, syncTracking } from '../services/fulfillment';
import { makeAdmin, makeOrder, makeVendor, prisma, seedCourier, wipe } from './fixtures';

async function packUntilReady(vendorUserId: string, vendorOrderId: string) {
  await markVendorOrderStatus(vendorUserId, vendorOrderId, FULFILLMENT_STATUS.PACKED);
  await markVendorOrderStatus(vendorUserId, vendorOrderId, FULFILLMENT_STATUS.READY_FOR_DISPATCH);
}

async function ledgerFor(vendorOrderId: string) {
  return prisma.ledgerEntry.findMany({ where: { vendorOrderId } });
}

describe('markVendorOrderStatus — packing transitions', () => {
  beforeEach(wipe);

  it('PENDING → PACKED → READY_FOR_DISPATCH with events, rollup and customer notify', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 2, unitPaisa: 40_000, vendorProfileId: profile.id }] });

    await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.PACKED);
    let vo = await prisma.vendorOrder.findUniqueOrThrow({ where: { id: order.vendorOrder.id } });
    expect(vo.fulfillmentStatus).toBe('PACKED');
    let master = await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } });
    expect(master.status).toBe('PROCESSING');

    await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.READY_FOR_DISPATCH);
    vo = await prisma.vendorOrder.findUniqueOrThrow({ where: { id: order.vendorOrder.id } });
    master = await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } });
    expect(vo.fulfillmentStatus).toBe('READY_FOR_DISPATCH');
    expect(master.status).toBe('READY_FOR_DISPATCH');

    const events = await prisma.orderStatusEvent.findMany({ where: { orderId: order.order.id, field: 'FULFILLMENT' } });
    expect(events.map((e) => e.toValue)).toEqual(['PACKED', 'READY_FOR_DISPATCH']);
    expect(events.every((e) => e.actorRole === 'VENDOR' && e.actorId === user.id)).toBe(true);

    const notes = await prisma.notification.findMany({ where: { userId: order.customer.id, type: 'ORDER_READY' } });
    expect(notes).toHaveLength(1); // notify only when ready for dispatch
  });

  it('rejects illegal jumps: vendor cannot set DELIVERED, DISPATCHED, or skip PACKED', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 1, unitPaisa: 30_000, vendorProfileId: profile.id }] });

    await expect(markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.DELIVERED)).rejects.toMatchObject({ status: 422 });
    await expect(markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.READY_FOR_DISPATCH)).rejects.toMatchObject({ status: 422 });
    await packUntilReady(user.id, order.vendorOrder.id);
    await expect(markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.DISPATCHED)).rejects.toMatchObject({ status: 422 });
    await expect(markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.PACKED)).rejects.toMatchObject({ status: 422 });

    // nothing changed despite the attempts
    const vo = await prisma.vendorOrder.findUniqueOrThrow({ where: { id: order.vendorOrder.id } });
    expect(vo.fulfillmentStatus).toBe('READY_FOR_DISPATCH');
  });

  it('enforces vendor ownership (403) for foreign sub-orders', async () => {
    const { user: attacker } = await makeVendor();
    const victim = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 1, unitPaisa: 30_000, vendorProfileId: victim.profile.id }] });
    await expect(markVendorOrderStatus(attacker.id, order.vendorOrder.id, FULFILLMENT_STATUS.PACKED)).rejects.toMatchObject({ status: 403 });
  });

  it('never downgrades a terminal master order (CANCELLED stays CANCELLED)', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 1, unitPaisa: 30_000, vendorProfileId: profile.id }] });
    await prisma.order.update({ where: { id: order.order.id }, data: { status: 'CANCELLED' } });
    await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.PACKED);
    const master = await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } });
    expect(master.status).toBe('CANCELLED');
  });
});

describe('bookShipment (sandbox courier)', () => {
  beforeEach(async () => {
    await wipe();
    await seedCourier();
  });

  it('requires READY_FOR_DISPATCH first, then books a labeled sandbox shipment', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 50_000, vendorProfileId: profile.id }],
      paymentMethod: PAYMENT_METHOD.COD,
      shippingPaisa: 24_900,
    });
    await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.PACKED);
    await expect(bookShipment(user.id, order.vendorOrder.id, 'SANDBOX', 'standard', 400)).rejects.toMatchObject({ status: 422 });

    await markVendorOrderStatus(user.id, order.vendorOrder.id, FULFILLMENT_STATUS.READY_FOR_DISPATCH);
    const shipment = await bookShipment(user.id, order.vendorOrder.id, 'SANDBOX', 'standard', 400);

    expect(shipment.status).toBe('LABEL_CREATED');
    expect(shipment.awbNo).toMatch(/^SANDBOX-AWB-/); // honest sandbox labeling
    expect(shipment.trackingCode).toBeTruthy();

    const vo = await prisma.vendorOrder.findUniqueOrThrow({ where: { id: order.vendorOrder.id } });
    expect(vo.fulfillmentStatus).toBe('DISPATCHED');
    const master = await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } });
    expect(master.status).toBe('DISPATCHED');

    const ev = await prisma.trackingEvent.findFirstOrThrow({ where: { shipmentId: shipment.id } });
    expect(ev.source).toBe('SANDBOX');
    expect(ev.note).toContain('SANDBOX');

    // COD collection obligation created: items + shipping
    const cod = await prisma.codCollection.findUniqueOrThrow({ where: { shipmentId: shipment.id } });
    expect(cod.amountDuePaisa).toBe(50_000 + 24_900);
    expect(cod.status).toBe('AWAITING');

    const note = await prisma.notification.findFirstOrThrow({ where: { userId: order.customer.id, type: 'ORDER_SHIPPED' } });
    expect(note.body).toContain(shipment.trackingCode ?? '???');

    // double-booking is illegal
    await expect(bookShipment(user.id, order.vendorOrder.id, 'SANDBOX', 'standard', 400)).rejects.toMatchObject({ status: 422 });
  });

  it('rejects couriers without a registered adapter', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 1, unitPaisa: 50_000, vendorProfileId: profile.id }] });
    await packUntilReady(user.id, order.vendorOrder.id);
    await expect(bookShipment(user.id, order.vendorOrder.id, 'TRAX', 'standard', 400)).rejects.toMatchObject({ status: 422 });
  });
});

describe('advanceShipment — courier flow drives delivery + ledger', () => {
  beforeEach(async () => {
    await wipe();
    await seedCourier();
  });

  async function bookDeliverable(order: Awaited<ReturnType<typeof makeOrder>>, vendorUser: { id: string }, vendorOrderId: string) {
    await packUntilReady(vendorUser.id, vendorOrderId);
    return bookShipment(vendorUser.id, vendorOrderId, 'SANDBOX', 'standard', 400);
  }

  it('rejects illegal courier jumps (LABEL_CREATED → DELIVERED)', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 1, unitPaisa: 50_000, vendorProfileId: profile.id }] });
    const shipment = await bookDeliverable(order, user, order.vendorOrder.id);
    await expect(advanceShipment(shipment.id, 'DELIVERED')).rejects.toMatchObject({ status: 422 });
    await expect(advanceShipment(shipment.id, 'RETURNED_TO_SENDER')).rejects.toMatchObject({ status: 422 });
  });

  it('walks to DELIVERED and posts SALE+COMMISSION exactly once for prepaid', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 2, unitPaisa: 40_000, vendorProfileId: profile.id }] });
    const shipment = await bookDeliverable(order, user, order.vendorOrder.id);

    await advanceShipment(shipment.id, 'PICKED_UP', 'Los Angeles hub');
    await advanceShipment(shipment.id, 'IN_TRANSIT', 'Multan');
    await advanceShipment(shipment.id, 'OUT_FOR_DELIVERY', 'Los Angeles');
    await expect(ledgerFor(order.vendorOrder.id)).resolves.toHaveLength(0); // nothing before delivery

    await advanceShipment(shipment.id, 'DELIVERED', 'Doorstep');

    const s = await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } });
    expect(s.status).toBe('DELIVERED');
    expect(s.deliveredAt).toBeInstanceOf(Date);
    const vo = await prisma.vendorOrder.findUniqueOrThrow({ where: { id: order.vendorOrder.id } });
    expect(vo.fulfillmentStatus).toBe('DELIVERED');
    const master = await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } });
    expect(master.status).toBe('DELIVERED');

    const entries = await ledgerFor(order.vendorOrder.id);
    const sale = entries.find((e) => e.entryType === LEDGER_TYPE.SALE);
    const comm = entries.find((e) => e.entryType === LEDGER_TYPE.COMMISSION);
    expect(sale?.amountPaisa).toBe(80_000);
    expect(comm?.amountPaisa).toBe(-applyBps(80_000, 1000));
    expect(sale?.settleEligibleAt).toBeInstanceOf(Date);

    await expect(prisma.notification.findFirst({ where: { userId: order.customer.id, type: 'ORDER_DELIVERED' } })).resolves.toBeTruthy();

    // DELIVERED is terminal for the shipment
    await expect(advanceShipment(shipment.id, 'IN_TRANSIT')).rejects.toMatchObject({ status: 422 });
  });

  it('respects a vendor-specific commission rate at posting time', async () => {
    const { user, profile } = await makeVendor({ commissionBps: 1500 });
    const order = await makeOrder({ lines: [{ qty: 1, unitPaisa: 100_000, vendorProfileId: profile.id }] });
    const shipment = await bookDeliverable(order, user, order.vendorOrder.id);
    await advanceShipment(shipment.id, 'PICKED_UP');
    await advanceShipment(shipment.id, 'IN_TRANSIT');
    await advanceShipment(shipment.id, 'OUT_FOR_DELIVERY');
    await advanceShipment(shipment.id, 'DELIVERED');
    const comm = (await ledgerFor(order.vendorOrder.id)).find((e) => e.entryType === LEDGER_TYPE.COMMISSION);
    expect(comm?.amountPaisa).toBe(-applyBps(100_000, 1500));
  });

  it('FAILED_DELIVERY → sub-order EXCEPTION, admins notified, collection stays AWAITING, no revenue', async () => {
    const admin = await makeAdmin();
    const { user, profile } = await makeVendor();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 60_000, vendorProfileId: profile.id }],
      paymentMethod: PAYMENT_METHOD.COD,
      shippingPaisa: 24_900,
    });
    const shipment = await bookDeliverable(order, user, order.vendorOrder.id);
    await advanceShipment(shipment.id, 'PICKED_UP');
    await advanceShipment(shipment.id, 'IN_TRANSIT');
    await advanceShipment(shipment.id, 'OUT_FOR_DELIVERY');
    await advanceShipment(shipment.id, 'FAILED_DELIVERY', 'Customer unavailable', 'wrong address', 'COURIER_API');

    const vo = await prisma.vendorOrder.findUniqueOrThrow({ where: { id: order.vendorOrder.id } });
    expect(vo.fulfillmentStatus).toBe('EXCEPTION');
    const cod = await prisma.codCollection.findFirstOrThrow({ where: { vendorOrderId: vo.id } });
    expect(cod.status).toBe('AWAITING'); // failed delivery never becomes revenue
    await expect(ledgerFor(vo.id)).resolves.toHaveLength(0);
    await expect(
      prisma.notification.findFirst({ where: { userId: admin.id, type: 'DELIVERY_FAILED' } }),
    ).resolves.toBeTruthy();
  });

  it('rollup: master stays at the LEAST advanced sub-order across vendors', async () => {
    const a = await makeVendor();
    const b = await makeVendor();
    const order = await makeOrder({
      lines: [
        { qty: 1, unitPaisa: 40_000, vendorProfileId: a.profile.id },
        { qty: 1, unitPaisa: 40_000, vendorProfileId: b.profile.id },
      ],
    });
    const [voA, voB] = order.vendorOrders;

    await packUntilReady(a.user.id, voA.id);
    await packUntilReady(b.user.id, voB.id);
    const shA = await bookShipment(a.user.id, voA.id, 'SANDBOX', 'standard', 400);
    const shB = await bookShipment(b.user.id, voB.id, 'SANDBOX', 'standard', 400);

    // A delivers; B still DISPATCHED → master must stay DISPATCHED
    await advanceShipment(shA.id, 'PICKED_UP');
    await advanceShipment(shA.id, 'IN_TRANSIT');
    await advanceShipment(shA.id, 'OUT_FOR_DELIVERY');
    await advanceShipment(shA.id, 'DELIVERED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } })).status).toBe('DISPATCHED');

    await advanceShipment(shB.id, 'PICKED_UP');
    await advanceShipment(shB.id, 'IN_TRANSIT');
    await advanceShipment(shB.id, 'OUT_FOR_DELIVERY');
    await advanceShipment(shB.id, 'DELIVERED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } })).status).toBe('DELIVERED');
  });
});

describe('recordDeliveredSubOrder — idempotency and COD gating', () => {
  beforeEach(wipe);

  it('posts once for prepaid, second call reports ALREADY_POSTED', async () => {
    const { profile } = await makeVendor();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 70_000, vendorProfileId: profile.id }],
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(),
    });
    await expect(recordDeliveredSubOrder(prisma, order.vendorOrder.id)).resolves.toEqual({ posted: true });
    await expect(recordDeliveredSubOrder(prisma, order.vendorOrder.id)).resolves.toMatchObject({ posted: false, reason: 'ALREADY_POSTED' });
    const sales = await prisma.ledgerEntry.findMany({ where: { vendorOrderId: order.vendorOrder.id, entryType: LEDGER_TYPE.SALE } });
    expect(sales).toHaveLength(1);
  });

  it('holds COD revenue until the collection is RECONCILED, then posts', async () => {
    const { profile } = await makeVendor();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 55_000, vendorProfileId: profile.id }],
      paymentMethod: PAYMENT_METHOD.COD,
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(),
      withCod: true,
    });
    await expect(recordDeliveredSubOrder(prisma, order.vendorOrder.id)).resolves.toMatchObject({ posted: false, reason: 'COD_NOT_RECONCILED' });
    await expect(ledgerFor(order.vendorOrder.id)).resolves.toHaveLength(0);

    await prisma.codCollection.updateMany({ where: { vendorOrderId: order.vendorOrder.id }, data: { status: 'RECONCILED' } });
    await expect(recordDeliveredSubOrder(prisma, order.vendorOrder.id)).resolves.toEqual({ posted: true });
    expect((await ledgerFor(order.vendorOrder.id)).map((e) => e.entryType).sort()).toEqual(['COMMISSION', 'SALE']);
  });
});

describe('syncTracking', () => {
  beforeEach(async () => {
    await wipe();
    await seedCourier();
  });

  it('appends adapter events labeled SANDBOX', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 1, unitPaisa: 20_000, vendorProfileId: profile.id }] });
    await packUntilReady(user.id, order.vendorOrder.id);
    const shipment = await bookShipment(user.id, order.vendorOrder.id, 'SANDBOX', 'standard', 400);

    const res = await syncTracking(shipment.id);
    expect(res.sandbox).toBe(true);
    expect(res.appended).toBeGreaterThan(0);
    const evs = await prisma.trackingEvent.findMany({ where: { shipmentId: shipment.id, source: 'SANDBOX' } });
    expect(evs.length).toBeGreaterThanOrEqual(2); // booking + synced
  });

  it('404 for unknown shipment', async () => {
    await expect(syncTracking('nonexistent')).rejects.toMatchObject({ status: 404 });
  });
});
