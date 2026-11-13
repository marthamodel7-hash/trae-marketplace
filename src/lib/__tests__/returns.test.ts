import { beforeEach, describe, expect, it } from 'vitest';
import { FULFILLMENT_STATUS, LEDGER_TYPE, PAYMENT_METHOD } from '../enums';
import { applyBps } from '../money';
import { adminDecideReturn, completeRefund, createReturnRequest } from '../services/returns';
import { makeAdmin, makeOrder, makeUser, makeVendor, prisma, setSettingRaw, wipe } from './fixtures';

const DAY = 24 * 60 * 60 * 1000;

function returnInput(orderItemId: string, quantity: number, overrides: Record<string, unknown> = {}) {
  return {
    orderItemId,
    quantity,
    reasonCode: 'WRONG_SIZE' as const,
    description: 'Too small',
    evidenceKeys: [] as string[],
    ...overrides,
  };
}

describe('createReturnRequest', () => {
  beforeEach(wipe);

  it('accepts a request inside the policy window and notifies admins', async () => {
    const { profile } = await makeVendor();
    const admin = await makeAdmin();
    const order = await makeOrder({
      lines: [{ qty: 2, unitPaisa: 40_000, vendorProfileId: profile.id }],
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(Date.now() - 2 * DAY), // delivered 2 days ago, window is 7
    });

    const req = await createReturnRequest(order.customer.id, returnInput(order.item.id, 1));
    expect(req.status).toBe('REQUESTED');
    expect(req.returnNo).toMatch(/^RTN-\d{4}-\d{6}$/);
    expect(req.vendorOrderId).toBe(order.vendorOrder.id);

    await expect(
      prisma.notification.findFirst({ where: { userId: admin.id, type: 'RETURN_REQUESTED' } }),
    ).resolves.toBeTruthy();
    await expect(
      prisma.notification.findFirst({ where: { userId: order.customer.id, type: 'RETURN_REQUESTED' } }),
    ).resolves.toBeTruthy();

    // master order status must NOT jump to RETURN_REQUESTED at request time
    const master = await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } });
    expect(master.status).not.toBe('RETURN_REQUESTED');

    // sub-order marker exists in the event stream
    const ev = await prisma.orderStatusEvent.findFirstOrThrow({ where: { orderId: order.order.id, toValue: 'RETURN_REQUESTED' } });
    expect(ev.field).toBe('FULFILLMENT');
  });

  it('rejects after the return window closes (policy days from deliveredAt)', async () => {
    const { profile } = await makeVendor();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 40_000, vendorProfileId: profile.id }],
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(Date.now() - 10 * DAY),
    });
    await expect(createReturnRequest(order.customer.id, returnInput(order.item.id, 1))).rejects.toMatchObject({
      status: 422,
      code: 'WINDOW_CLOSED',
    });

    await setSettingRaw('returns.policyDays', 14); // widen window → now allowed
    const req = await createReturnRequest(order.customer.id, returnInput(order.item.id, 1));
    expect(req.status).toBe('REQUESTED');
  });

  it('enforces qty ≤ purchased − refunded − open requests, ownership, and delivered state', async () => {
    const { profile } = await makeVendor();
    const order = await makeOrder({
      lines: [{ qty: 2, unitPaisa: 40_000, vendorProfileId: profile.id }],
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(),
    });

    await expect(createReturnRequest(order.customer.id, returnInput(order.item.id, 3))).rejects.toMatchObject({ status: 422 });

    // one unit open…
    await createReturnRequest(order.customer.id, returnInput(order.item.id, 1));
    // …so only one more is returnable
    await expect(createReturnRequest(order.customer.id, returnInput(order.item.id, 2))).rejects.toMatchObject({ status: 422 });

    // someone else's order
    const stranger = await makeUser('CUSTOMER');
    await expect(createReturnRequest(stranger.id, returnInput(order.item.id, 1))).rejects.toMatchObject({ status: 404 });

    // undelivered sub-order
    const pending = await makeOrder({ lines: [{ qty: 1, unitPaisa: 10_000, vendorProfileId: profile.id }] });
    await expect(createReturnRequest(pending.customer.id, returnInput(pending.item.id, 1))).rejects.toMatchObject({
      status: 422,
      code: 'NOT_DELIVERED',
    });
  });

  it('validates evidence keys against the private-upload pattern', async () => {
    const { profile } = await makeVendor();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 40_000, vendorProfileId: profile.id }],
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(),
    });
    await expect(
      createReturnRequest(order.customer.id, returnInput(order.item.id, 1, { evidenceKeys: ['../../etc/passwd'] })),
    ).rejects.toMatchObject({ status: 422 });

    const key = `return-evidence/${order.customer.id}/abcd1234abcd1234.png`;
    const req = await createReturnRequest(order.customer.id, returnInput(order.item.id, 1, { evidenceKeys: [key] }));
    const withEv = await prisma.returnRequest.findUniqueOrThrow({ where: { id: req.id }, include: { evidence: true } });
    expect(withEv.evidence).toHaveLength(1);
    expect(withEv.evidence[0].mime).toBe('image/png');
  });
});

describe('adminDecideReturn + completeRefund', () => {
  beforeEach(wipe);

  it('403 for non-admins', async () => {
    const { user, profile } = await makeVendor();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 40_000, vendorProfileId: profile.id }],
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(),
    });
    const req = await createReturnRequest(order.customer.id, returnInput(order.item.id, 1));
    await expect(adminDecideReturn(user.id, req.id, 'APPROVE')).rejects.toMatchObject({ status: 403 });
  });

  it('REJECT then a second decision is illegal; REQUEST_INFO asks the customer', async () => {
    const { profile } = await makeVendor();
    const admin = await makeAdmin();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 40_000, vendorProfileId: profile.id }],
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(),
    });
    const req = await createReturnRequest(order.customer.id, returnInput(order.item.id, 1));

    await adminDecideReturn(admin.id, req.id, 'REQUEST_INFO', 'add photos');
    let r = await prisma.returnRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(r.status).toBe('ADDITIONAL_INFO_REQUESTED');

    await adminDecideReturn(admin.id, req.id, 'REJECT', 'wear and tear');
    r = await prisma.returnRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(r.status).toBe('REJECTED');
    const revert = await prisma.orderStatusEvent.findFirst({ where: { orderId: order.order.id, toValue: 'DELIVERED' } });
    expect(revert?.fromValue).toBe('RETURN_REQUESTED'); // sub-order marker reverted

    await expect(adminDecideReturn(admin.id, req.id, 'APPROVE')).rejects.toMatchObject({ status: 422 });
    await expect(prisma.refund.count({ where: { orderId: order.order.id } })).resolves.toBe(0);
  });

  it('APPROVE recomputes the partial refund from line proportions and posts ledger reversals', async () => {
    const { profile } = await makeVendor();
    const admin = await makeAdmin();
    // 2 × Rs 400 = 80000p line; returning 1 of 2 → 40000p refund
    const order = await makeOrder({
      lines: [{ qty: 2, unitPaisa: 40_000, vendorProfileId: profile.id }],
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(),
    });
    const req = await createReturnRequest(order.customer.id, returnInput(order.item.id, 1));
    await adminDecideReturn(admin.id, req.id, 'APPROVE', 'OK');

    const refund = await prisma.refund.findFirstOrThrow({ where: { orderId: order.order.id } });
    expect(refund.amountPaisa).toBe(40_000);
    expect(refund.status).toBe('PROCESSING'); // prepaid: bank transfer still pending
    expect(refund.paymentId).toBe(order.payment.id);

    const entries = await prisma.ledgerEntry.findMany({ where: { reference: { contains: refund.id } } });
    const debit = entries.find((e) => e.entryType === LEDGER_TYPE.REFUND);
    const reversal = entries.find((e) => e.entryType === LEDGER_TYPE.COMMISSION);
    expect(debit?.amountPaisa).toBe(-40_000);
    expect(reversal?.amountPaisa).toBe(applyBps(40_000, 1000)); // commission credited back

    const oi = await prisma.orderItem.findUniqueOrThrow({ where: { id: order.item.id } });
    expect(oi.refundedQuantity).toBe(1);
    const vo = await prisma.vendorOrder.findUniqueOrThrow({ where: { id: order.vendorOrder.id } });
    expect(vo.fulfillmentStatus).toBe('RETURNED');
    const r = await prisma.returnRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(r.status).toBe('REFUND_INITIATED');
    expect(r.refundId).toBe(refund.id);

    // complete without reference → 400 with exact contract message
    await expect(completeRefund(admin.id, refund.id, '   ')).rejects.toMatchObject({
      status: 400,
      message: 'refund cannot be completed without a recorded bank transfer reference',
    });

    await completeRefund(admin.id, refund.id, 'ACH-TRX-998877');
    const done = await prisma.refund.findUniqueOrThrow({ where: { id: refund.id } });
    expect(done.status).toBe('COMPLETED');
    expect(done.bankReference).toBe('ACH-TRX-998877');

    const master = await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } });
    expect(master.paymentStatus).toBe('PARTIALLY_REFUNDED'); // 40000 of 80000
    expect(master.status).not.toBe('REFUNDED');
    await expect(completeRefund(admin.id, refund.id, 'again')).rejects.toMatchObject({ status: 422 });
  });

  it('COD approvals settle immediately and fully refunding flips order to REFUNDED', async () => {
    const { profile } = await makeVendor();
    const admin = await makeAdmin();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 50_000, vendorProfileId: profile.id }],
      paymentMethod: PAYMENT_METHOD.COD,
      fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED,
      deliveredAt: new Date(),
    });
    // simulate the cash having been collected & reconciled
    await prisma.payment.update({ where: { id: order.payment.id }, data: { status: 'RECONCILED' } });
    await prisma.order.update({ where: { id: order.order.id }, data: { paymentStatus: 'COLLECTED' } });

    const req = await createReturnRequest(order.customer.id, returnInput(order.item.id, 1));
    await adminDecideReturn(admin.id, req.id, 'APPROVE');

    const refund = await prisma.refund.findFirstOrThrow({ where: { orderId: order.order.id } });
    expect(refund.amountPaisa).toBe(50_000);
    expect(refund.status).toBe('COMPLETED');
    const master = await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } });
    expect(master.paymentStatus).toBe('REFUNDED');
    expect(master.status).toBe('REFUNDED');
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: order.payment.id } });
    expect(payment.status).toBe('REFUNDED');
    const r = await prisma.returnRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(r.status).toBe('COMPLETED');
  });
});
