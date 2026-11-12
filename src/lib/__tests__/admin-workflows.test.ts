import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { FULFILLMENT_STATUS, LEDGER_TYPE, ORDER_STATUS, PAYMENT_METHOD, PRODUCT_STATUS, SHIPMENT_STATUS, VERSION_STATUS } from '../enums';
import { addManualTrackingEvent, approveProductVersion, decideVendorApplication, moderateApplicationProduct, reconcileCollections, recordCollection } from '../services/admin';
import { decreaseVariantStock, productInputSchema, submitProductChanges, type ProductInput } from '../services/vendor';
import { makeAdmin, makeOrder, makeProduct, makeVendor, prisma, seedCourier, wipe } from './fixtures';

const STOCK_DELTA = 5;
const CHANGED_PRICE_PAISA = 65_000;

async function productFixture() {
  const vendor = await makeVendor();
  const product = await makeProduct(vendor.profile.id);
  const admin = await makeAdmin();
  return { ...vendor, ...product, admin };
}

type ProductFixture = Awaited<ReturnType<typeof productFixture>>;

function productInput(fixture: ProductFixture, stockDelta = STOCK_DELTA): ProductInput {
  return productInputSchema.parse({
    title: 'Reviewed cotton tee',
    description: 'An oversized cotton tee with reinforced seams and a relaxed fit.',
    fabric: 'Cotton jersey',
    categoryId: fixture.category.id,
    pricePaisa: CHANGED_PRICE_PAISA,
    sizes: ['M'],
    colors: ['Black'],
    imageUrls: ['/uploads/0123456789abcdef.webp'],
    variants: [{ size: 'M', color: 'Black', stock: fixture.variant.stock + stockDelta, priceDeltaPaisa: 0 }],
  });
}

async function submitVersion(fixture: ProductFixture, input = productInput(fixture)) {
  const result = await submitProductChanges(fixture.user, fixture.profile, fixture.product.id, input);
  expect(result.kind).toBe('VERSION');
  if (!result.versionId) throw new Error('Expected a pending product version');
  return prisma.productVersion.findUniqueOrThrow({ where: { id: result.versionId } });
}

async function expectUnreviewed(fixture: ProductFixture, versionId: string, stock: number) {
  expect(await prisma.productVersion.findUniqueOrThrow({ where: { id: versionId } })).toMatchObject({
    status: VERSION_STATUS.PENDING, reviewedAt: null, reviewedBy: null,
  });
  expect(await prisma.product.findUniqueOrThrow({ where: { id: fixture.product.id } })).toMatchObject({
    title: fixture.product.title, basePricePaisa: fixture.product.basePricePaisa,
  });
  expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: fixture.variant.id } })).toMatchObject({ stock });
  expect(await prisma.notification.count({ where: { userId: fixture.user.id, type: 'PRODUCT_MODERATION' } })).toBe(0);
  expect(await prisma.auditLog.count({ where: { entityId: versionId, action: 'PRODUCT_VERSION_APPROVED' } })).toBe(0);
}

// Uses the existing serial test harness and real trae_test fixtures; no mocked services.
beforeEach(wipe);
afterAll(wipe);

describe('admin application approval keeps product reviews independent', () => {
  it('approves the vendor without publishing unreviewed application products', async () => {
    const admin = await makeAdmin();
    const vendor = await makeVendor({ status: 'PENDING' });
    const application = await prisma.vendorApplication.create({
      data: { vendorId: vendor.profile.id, submittedData: '{}' },
    });
    const pending = await makeProduct(vendor.profile.id);
    const reviewed = await makeProduct(vendor.profile.id);
    await prisma.product.updateMany({
      where: { id: { in: [pending.product.id, reviewed.product.id] } },
      data: { applicationId: application.id, status: PRODUCT_STATUS.PENDING, publishedAt: null },
    });
    await moderateApplicationProduct(admin, reviewed.product.id, 'APPROVE');

    await decideVendorApplication(admin, application.id, 'APPROVE', undefined);

    expect(await prisma.vendorApplication.findUniqueOrThrow({ where: { id: application.id } })).toMatchObject({ status: 'APPROVED', decidedBy: admin.id });
    expect(await prisma.vendorProfile.findUniqueOrThrow({ where: { id: vendor.profile.id } })).toMatchObject({ status: 'APPROVED' });
    expect(await prisma.product.findUniqueOrThrow({ where: { id: pending.product.id } })).toMatchObject({ status: PRODUCT_STATUS.PENDING, publishedAt: null });
    expect(await prisma.product.findUniqueOrThrow({ where: { id: reviewed.product.id } })).toMatchObject({ status: PRODUCT_STATUS.PUBLISHED });

    await moderateApplicationProduct(admin, pending.product.id, 'APPROVE');
    expect(await prisma.product.findUniqueOrThrow({ where: { id: pending.product.id } })).toMatchObject({ status: PRODUCT_STATUS.PUBLISHED, publishedAt: expect.any(Date) });
  });

  it.each([
    ['REJECT', PRODUCT_STATUS.REJECTED],
    ['REQUEST_CORRECTIONS', PRODUCT_STATUS.DRAFT],
  ] as const)('retains the %s cascade for pending products', async (decision, expectedStatus) => {
    const admin = await makeAdmin();
    const vendor = await makeVendor({ status: 'PENDING' });
    const application = await prisma.vendorApplication.create({ data: { vendorId: vendor.profile.id, submittedData: '{}' } });
    const { product } = await makeProduct(vendor.profile.id);
    await prisma.product.update({ where: { id: product.id }, data: { applicationId: application.id, status: PRODUCT_STATUS.PENDING } });

    await decideVendorApplication(admin, application.id, decision, 'Please correct the application');

    expect(await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).toMatchObject({ status: expectedStatus, rejectionReason: 'Please correct the application', publishedAt: null });
  });
});

describe('admin version approval applies stock deltas to live inventory', () => {
  it.each([0, STOCK_DELTA, -STOCK_DELTA])('preserves purchases and emergency decreases when applying delta %i', async (delta) => {
    const fixture = await productFixture();
    const version = await submitVersion(fixture, productInput(fixture, delta));
    expect(JSON.parse(version.data).stockDeltas).toEqual({ [fixture.variant.id]: delta });
    const purchaseQuantity = 3;
    await makeOrder({ lines: [{ qty: purchaseQuantity, unitPaisa: fixture.product.basePricePaisa, vendorProfileId: fixture.profile.id, product: fixture }] });
    // makeOrder records the purchase; fixtures do not decrement inventory like checkout does.
    await prisma.productVariant.update({ where: { id: fixture.variant.id }, data: { stock: { decrement: purchaseQuantity } } });

    await approveProductVersion(fixture.admin, version.id);

    expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: fixture.variant.id } })).toMatchObject({ stock: fixture.variant.stock - purchaseQuantity + delta });
    expect(await prisma.product.findUniqueOrThrow({ where: { id: fixture.product.id } })).toMatchObject({ basePricePaisa: CHANGED_PRICE_PAISA });

    // Submit another version, then use the actual emergency-decrease service before approval.
    const nextVersion = await submitVersion(fixture, productInput(fixture, delta * 2 - purchaseQuantity));
    const decreasedStock = 20;
    await decreaseVariantStock(fixture.user, fixture.profile, fixture.product.id, fixture.variant.id, decreasedStock);
    await approveProductVersion(fixture.admin, nextVersion.id);
    expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: fixture.variant.id } })).toMatchObject({ stock: decreasedStock + delta });
  });

  it('deactivates omitted sold variants, preserves history, and reactivates proposed variants', async () => {
    const fixture = await productFixture();
    const purchase = await makeOrder({ lines: [{ qty: 1, unitPaisa: fixture.product.basePricePaisa, vendorProfileId: fixture.profile.id, product: fixture }] });
    const inactive = await prisma.productVariant.create({
      data: { productId: fixture.product.id, size: 'L', color: 'Black', sku: `${fixture.product.slug}-large`, stock: 10, active: false },
    });
    const version = await submitVersion(fixture, {
      ...productInput(fixture), sizes: ['L', 'XL'], variants: [
        { size: 'L', color: 'Black', stock: 12, priceDeltaPaisa: 100 },
        { size: 'XL', color: 'Black', stock: 7, priceDeltaPaisa: 200 },
      ],
    });
    await decreaseVariantStock(fixture.user, fixture.profile, fixture.product.id, inactive.id, 8);

    await approveProductVersion(fixture.admin, version.id);

    const variants = await prisma.productVariant.findMany({ where: { productId: fixture.product.id } });
    expect(variants).toHaveLength(3);
    expect(variants).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: fixture.variant.id, active: false, stock: fixture.variant.stock }),
      expect.objectContaining({ id: inactive.id, active: true, stock: 10, priceDeltaPaisa: 100 }),
      expect.objectContaining({ size: 'XL', color: 'Black', active: true, stock: 7, priceDeltaPaisa: 200 }),
    ]));
    expect(await prisma.orderItem.findUniqueOrThrow({ where: { id: purchase.item.id } })).toMatchObject({ variantId: fixture.variant.id });
  });

  it('allows one concurrent approval and rejects retries without applying an increment twice', async () => {
    const fixture = await productFixture();
    const version = await submitVersion(fixture);

    const results = await Promise.allSettled([
      approveProductVersion(fixture.admin, version.id),
      approveProductVersion(fixture.admin, version.id),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { status: 409, code: 'ALREADY_REVIEWED' } });
    await expect(approveProductVersion(fixture.admin, version.id)).rejects.toMatchObject({ status: 409, code: 'ALREADY_REVIEWED' });
    expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: fixture.variant.id } })).toMatchObject({ stock: fixture.variant.stock + STOCK_DELTA });
    expect(await prisma.productVersion.findUniqueOrThrow({ where: { id: version.id } })).toMatchObject({ status: VERSION_STATUS.APPROVED, reviewedBy: fixture.admin.id });
    expect(await prisma.notification.count({ where: { userId: fixture.user.id, type: 'PRODUCT_MODERATION' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { entityId: version.id, action: 'PRODUCT_VERSION_APPROVED' } })).toBe(1);
  });

  it('rolls back the entire approval if a negative delta would overdraw current stock', async () => {
    const fixture = await productFixture();
    const version = await submitVersion(fixture, productInput(fixture, -10));
    await decreaseVariantStock(fixture.user, fixture.profile, fixture.product.id, fixture.variant.id, 3);

    await expect(approveProductVersion(fixture.admin, version.id)).rejects.toMatchObject({ status: 409, code: 'STOCK_CONFLICT' });

    await expectUnreviewed(fixture, version.id, 3);
    expect(await prisma.productImage.count({ where: { productId: fixture.product.id } })).toBe(0);
  });

  it.each([undefined, {}])('rejects missing existing-variant deltas instead of guessing a baseline (%j)', async (stockDeltas) => {
    const fixture = await productFixture();
    const version = await submitVersion(fixture);
    await prisma.productVersion.update({ where: { id: version.id }, data: { data: JSON.stringify({ ...JSON.parse(version.data), stockDeltas }) } });
    await decreaseVariantStock(fixture.user, fixture.profile, fixture.product.id, fixture.variant.id, 2);

    await expect(approveProductVersion(fixture.admin, version.id)).rejects.toMatchObject({ status: 409, code: 'STALE_STOCK_SNAPSHOT' });

    await expectUnreviewed(fixture, version.id, 2);
  });

  it.each(['5', 0.5, 100_001, -100_001, null])('rejects invalid delta %j without changing the live listing', async (delta) => {
    const fixture = await productFixture();
    const version = await submitVersion(fixture);
    await prisma.productVersion.update({ where: { id: version.id }, data: { data: JSON.stringify({ ...JSON.parse(version.data), stockDeltas: { [fixture.variant.id]: delta } }) } });

    await expect(approveProductVersion(fixture.admin, version.id)).rejects.toMatchObject({ status: 422, code: 'BAD_STOCK_DELTA' });

    await expectUnreviewed(fixture, version.id, fixture.variant.stock);
  });

  it('rejects delta IDs that do not belong to proposed existing variants', async () => {
    const fixture = await productFixture();
    const version = await submitVersion(fixture);
    await prisma.productVersion.update({ where: { id: version.id }, data: { data: JSON.stringify({ ...JSON.parse(version.data), stockDeltas: { [fixture.variant.id]: STOCK_DELTA, 'unknown-variant': 10 } }) } });

    await expect(approveProductVersion(fixture.admin, version.id)).rejects.toMatchObject({ status: 409, code: 'STALE_STOCK_SNAPSHOT' });

    await expectUnreviewed(fixture, version.id, fixture.variant.stock);
  });

  it('rejects repeated size/color combinations rather than applying a delta twice', async () => {
    const fixture = await productFixture();
    const version = await submitVersion(fixture);
    const snapshot = JSON.parse(version.data);
    await prisma.productVersion.update({ where: { id: version.id }, data: { data: JSON.stringify({ ...snapshot, variants: [...snapshot.variants, ...snapshot.variants] }) } });

    await expect(approveProductVersion(fixture.admin, version.id)).rejects.toMatchObject({ status: 422, code: 'BAD_VARIANTS' });

    await expectUnreviewed(fixture, version.id, fixture.variant.stock);
  });

  it('keeps stock and active flags unchanged for a content-only snapshot without variants', async () => {
    const fixture = await productFixture();
    const version = await prisma.productVersion.create({
      data: { productId: fixture.product.id, changeType: 'CONTENT', data: JSON.stringify({ title: 'Updated content only' }) },
    });
    await decreaseVariantStock(fixture.user, fixture.profile, fixture.product.id, fixture.variant.id, 4);

    await approveProductVersion(fixture.admin, version.id);

    expect(await prisma.product.findUniqueOrThrow({ where: { id: fixture.product.id } })).toMatchObject({ title: 'Updated content only' });
    expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: fixture.variant.id } })).toMatchObject({ stock: 4, active: true });
  });
});

describe('admin manual shipment events use fulfillment and finance workflows', () => {
  it('rolls up only after all sub-orders deliver and posts prepaid revenue once per sub-order', async () => {
    const admin = await makeAdmin();
    const vendors = [await makeVendor(), await makeVendor()];
    const order = await makeOrder({
      lines: vendors.map((vendor) => ({ qty: 2, unitPaisa: 40_000, vendorProfileId: vendor.profile.id })),
      paymentMethod: PAYMENT_METHOD.BANK_TRANSFER,
      orderStatus: ORDER_STATUS.IN_TRANSIT,
      fulfillmentStatus: FULFILLMENT_STATUS.IN_TRANSIT,
    });
    const shipments = await Promise.all(order.vendorOrders.map((vo) => prisma.shipment.create({
      data: { vendorOrderId: vo.id, status: SHIPMENT_STATUS.OUT_FOR_DELIVERY },
    })));

    for (const [index, shipment] of shipments.entries()) {
      await addManualTrackingEvent(admin, shipment.id, SHIPMENT_STATUS.DELIVERED, 'Doorstep', 'Received by customer');
      expect(await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } })).toMatchObject({ status: SHIPMENT_STATUS.DELIVERED, deliveredAt: expect.any(Date) });
      expect(await prisma.vendorOrder.findUniqueOrThrow({ where: { id: shipment.vendorOrderId } })).toMatchObject({ fulfillmentStatus: FULFILLMENT_STATUS.DELIVERED });
      expect(await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } })).toMatchObject({ status: index === 0 ? ORDER_STATUS.IN_TRANSIT : ORDER_STATUS.DELIVERED });
      expect(await prisma.trackingEvent.findMany({ where: { shipmentId: shipment.id } })).toEqual([
        expect.objectContaining({ status: SHIPMENT_STATUS.DELIVERED, source: 'MANUAL', location: 'Doorstep', note: 'Received by customer' }),
      ]);
      expect(await prisma.ledgerEntry.findMany({ where: { vendorOrderId: shipment.vendorOrderId } })).toEqual(expect.arrayContaining([
        expect.objectContaining({ entryType: LEDGER_TYPE.SALE, amountPaisa: 80_000, settleEligibleAt: expect.any(Date) }),
        expect.objectContaining({ entryType: LEDGER_TYPE.COMMISSION, amountPaisa: -8_000 }),
      ]));
      expect(await prisma.auditLog.findFirst({ where: { action: 'TRACKING_EVENT_ADDED', entityId: shipment.id, actorId: admin.id } })).not.toBeNull();
      await expect(addManualTrackingEvent(admin, shipment.id, SHIPMENT_STATUS.DELIVERED, undefined, undefined)).rejects.toMatchObject({ status: 422, code: 'ILLEGAL_TRANSITION' });
      expect(await prisma.ledgerEntry.count({ where: { vendorOrderId: shipment.vendorOrderId } })).toBe(2);
    }
    expect(await prisma.notification.count({ where: { userId: order.customer.id, type: 'ORDER_DELIVERED' } })).toBe(2);
    expect(await prisma.orderStatusEvent.count({ where: { orderId: order.order.id, field: 'ORDER', toValue: ORDER_STATUS.DELIVERED } })).toBe(1);
    expect(await prisma.orderStatusEvent.count({ where: { orderId: order.order.id, field: 'FULFILLMENT', toValue: FULFILLMENT_STATUS.DELIVERED } })).toBe(2);
  });

  it('rejects a skipped courier transition without events, ledger, or admin audit', async () => {
    const admin = await makeAdmin();
    const vendor = await makeVendor();
    const order = await makeOrder({ lines: [{ qty: 1, unitPaisa: 40_000, vendorProfileId: vendor.profile.id }] });
    const shipment = await prisma.shipment.create({ data: { vendorOrderId: order.vendorOrder.id, status: SHIPMENT_STATUS.LABEL_CREATED } });

    await expect(addManualTrackingEvent(admin, shipment.id, SHIPMENT_STATUS.DELIVERED, undefined, undefined)).rejects.toMatchObject({ status: 422, code: 'ILLEGAL_TRANSITION' });

    expect(await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } })).toMatchObject({ status: SHIPMENT_STATUS.LABEL_CREATED, deliveredAt: null });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.order.id } })).toMatchObject({ status: ORDER_STATUS.CONFIRMED });
    expect(await prisma.trackingEvent.count({ where: { shipmentId: shipment.id } })).toBe(0);
    expect(await prisma.ledgerEntry.count({ where: { vendorOrderId: order.vendorOrder.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { entityId: shipment.id } })).toBe(0);
  });

  it('keeps manual COD delivery gated until reconciliation and links the vendor to finance', async () => {
    const admin = await makeAdmin();
    const vendor = await makeVendor();
    await seedCourier();
    const order = await makeOrder({
      lines: [{ qty: 1, unitPaisa: 50_000, vendorProfileId: vendor.profile.id }],
      paymentMethod: PAYMENT_METHOD.COD,
      fulfillmentStatus: FULFILLMENT_STATUS.IN_TRANSIT,
      deliveredAt: new Date(), withCod: true,
    });
    const shipment = await prisma.shipment.findFirstOrThrow({ where: { vendorOrderId: order.vendorOrder.id } });
    await prisma.shipment.update({ where: { id: shipment.id }, data: { status: SHIPMENT_STATUS.OUT_FOR_DELIVERY, deliveredAt: null } });

    await addManualTrackingEvent(admin, shipment.id, SHIPMENT_STATUS.DELIVERED, undefined, undefined);
    expect(await prisma.ledgerEntry.count({ where: { vendorOrderId: order.vendorOrder.id } })).toBe(0);
    const collectionId = await recordCollection('SANDBOX', shipment.id, 50_000, 0, admin);
    const result = await reconcileCollections(admin, [collectionId], 'SANDBOX', 50_000, 50_000);

    expect(result).toMatchObject({ variance: 0, revenuePosted: 1 });
    expect(await prisma.notification.findFirstOrThrow({ where: { userId: vendor.user.id, type: 'COD_RECONCILED' } })).toMatchObject({ link: '/vendor/finance' });
  });
});
