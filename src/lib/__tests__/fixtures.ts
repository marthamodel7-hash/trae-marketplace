import { prisma } from '../db';
import { formatOrderNo, formatVendorOrderNo, shortId } from '../ids';
import { FULFILLMENT_STATUS, ORDER_STATUS, PAYMENT_METHOD } from '../enums';

/**
 * Test fixtures for the isolated trae_test database (see .env.test +
 * global-setup.ts). Nothing here touches the dev database; every test file
 * starts with wipe() and creates exactly the rows it needs.
 */

export { prisma };

const PW = '$2a$10$notarealhashnotarealhashnotarealhashnotarealhash';

/** FK-safe full wipe — also resets PlatformSetting counters between tests. */
export async function wipe(): Promise<void> {
  await prisma.trackingEvent.deleteMany();
  await prisma.codCollection.deleteMany();
  await prisma.codReconciliation.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.returnEvidence.deleteMany();
  await prisma.returnItem.deleteMany();
  await prisma.returnRequest.deleteMany();
  await prisma.refund.deleteMany();
  await prisma.paymentAttempt.deleteMany();
  await prisma.paymentWebhookEvent.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.payoutRequest.deleteMany();
  await prisma.orderStatusEvent.deleteMany();
  await prisma.vendorOrderItem.deleteMany();
  await prisma.vendorOrder.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.cartItem.deleteMany();
  await prisma.cart.deleteMany();
  await prisma.wishlistItem.deleteMany();
  await prisma.wishlist.deleteMany();
  await prisma.productVersion.deleteMany();
  await prisma.productVariant.deleteMany();
  await prisma.productImage.deleteMany();
  await prisma.product.deleteMany();
  await prisma.vendorDocument.deleteMany();
  await prisma.vendorBankAccount.deleteMany();
  await prisma.vendorApplicationReview.deleteMany();
  await prisma.vendorApplication.deleteMany();
  await prisma.vendorProfile.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.address.deleteMany();
  await prisma.session.deleteMany();
  await prisma.category.deleteMany();
  await prisma.commissionRule.deleteMany();
  await prisma.shippingRate.deleteMany();
  await prisma.courierService.deleteMany();
  await prisma.courierProvider.deleteMany();
  await prisma.platformSetting.deleteMany();
  await prisma.user.deleteMany();
}

let seq = 1000;
const nextSeq = () => ++seq;

export async function makeUser(role: 'CUSTOMER' | 'VENDOR' | 'ADMIN' | 'SUPER_ADMIN') {
  return prisma.user.create({
    data: { email: `${role.toLowerCase()}-${shortId(6)}@test.local`, name: `${role} Tester`, passwordHash: PW, role },
  });
}

export async function makeVendor(opts: { commissionBps?: number | null; status?: string } = {}) {
  const user = await makeUser('VENDOR');
  const slug = `store-${shortId(5)}`;
  const profile = await prisma.vendorProfile.create({
    data: {
      userId: user.id,
      storeName: `Store ${slug}`,
      slug,
      legalName: 'Test DTR',
      phone: '0300-1111111',
      status: opts.status ?? 'APPROVED',
      commissionBps: opts.commissionBps ?? null,
    },
  });
  return { user, profile };
}

export async function makeAdmin(role: 'ADMIN' | 'SUPER_ADMIN' = 'ADMIN') {
  return makeUser(role);
}

export async function makeProduct(vendorId: string, pricePaisa = 50000) {
  const tag = shortId(4);
  const category = await prisma.category.create({ data: { name: `Cat ${tag}`, slug: `cat-${tag}` } });
  const product = await prisma.product.create({
    data: {
      vendorId,
      categoryId: category.id,
      slug: `tee-${tag}`,
      title: `Oversized Tee ${tag}`,
      basePricePaisa: pricePaisa,
      status: 'PUBLISHED',
      sizesCsv: 'M,L',
      colorsCsv: 'Black',
    },
  });
  const variant = await prisma.productVariant.create({
    data: { productId: product.id, size: 'M', color: 'Black', sku: `SKU-${tag}`, stock: 50 },
  });
  return { category, product, variant };
}

export type OrderLine = { qty: number; unitPaisa: number; vendorProfileId: string; product?: Awaited<ReturnType<typeof makeProduct>> };

export type MakeOrderOpts = {
  lines: OrderLine[];
  paymentMethod?: (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];
  orderStatus?: string;
  fulfillmentStatus?: string;
  shippingPaisa?: number;
  commissionBps?: number;
  /** Create a DELIVERED shipment per sub-order with this deliveredAt. */
  deliveredAt?: Date;
  /** Create a CodCollection (AWAITING) per sub-order. */
  withCod?: boolean;
  city?: string;
};

/**
 * Mirrors what checkout produces: master Order → per-vendor VendorOrders →
 * OrderItems/VendorOrderItems → one Payment. All paisa integers.
 */
export async function makeOrder(opts: MakeOrderOpts) {
  const customer = await makeUser('CUSTOMER');
  const paymentMethod = opts.paymentMethod ?? PAYMENT_METHOD.BANK_TRANSFER;
  const shippingPaisa = opts.shippingPaisa ?? 0;
  const commissionBps = opts.commissionBps ?? 1000;

  const byVendor = new Map<string, OrderLine[]>();
  for (const line of opts.lines) {
    const arr = byVendor.get(line.vendorProfileId) ?? [];
    arr.push(line);
    byVendor.set(line.vendorProfileId, arr);
  }

  let subtotal = 0;
  for (const line of opts.lines) subtotal += line.qty * line.unitPaisa;

  const order = await prisma.order.create({
    data: {
      orderNo: formatOrderNo(nextSeq()),
      userId: customer.id,
      addressSnapshot: JSON.stringify({
        recipient: 'Test Buyer',
        phone: '0300-2222222',
        line1: 'Street 1, Block B',
        city: opts.city ?? 'Los Angeles',
        province: 'California',
      }),
      paymentMethod,
      paymentStatus: paymentMethod === PAYMENT_METHOD.COD ? 'UNPAID' : 'PAID',
      status: opts.orderStatus ?? ORDER_STATUS.CONFIRMED,
      subtotalPaisa: subtotal,
      shippingPaisa,
      totalPaisa: subtotal + shippingPaisa,
    },
  });

  const items: { id: string; vendorId: string }[] = [];
  const vendorOrders: Awaited<ReturnType<typeof prisma.vendorOrder.create>>[] = [];

  for (const [vendorId, lines] of byVendor) {
    const vo = await prisma.vendorOrder.create({
      data: {
        vendorOrderNo: formatVendorOrderNo(nextSeq()),
        orderId: order.id,
        vendorId,
        fulfillmentStatus: opts.fulfillmentStatus ?? FULFILLMENT_STATUS.PENDING,
        itemsTotalPaisa: lines.reduce((a, l) => a + l.qty * l.unitPaisa, 0),
        shippingPaisa,
      },
    });
    vendorOrders.push(vo);
    for (const line of lines) {
      const product = line.product ?? (await makeProduct(vendorId, line.unitPaisa));
      const oi = await prisma.orderItem.create({
        data: {
          orderId: order.id,
          productId: product.product.id,
          variantId: product.variant.id,
          vendorId,
          titleSnapshot: product.product.title,
          variantLabel: 'Black / M',
          unitPricePaisa: line.unitPaisa,
          quantity: line.qty,
          lineTotalPaisa: line.qty * line.unitPaisa,
          commissionBps,
        },
      });
      items.push({ id: oi.id, vendorId });
      await prisma.vendorOrderItem.create({ data: { vendorOrderId: vo.id, orderItemId: oi.id, quantity: line.qty } });
    }

    if (opts.deliveredAt) {
      const provider = await prisma.courierProvider.findFirst({ where: { code: 'SANDBOX' } });
      const shipment = await prisma.shipment.create({
        data: {
          vendorOrderId: vo.id,
          providerId: provider?.id ?? null,
          trackingCode: `SBXTEST${shortId(6)}`,
          awbNo: `SANDBOX-AWB-${shortId(3).toUpperCase()}`,
          status: 'DELIVERED',
          deliveredAt: opts.deliveredAt,
          weightGrams: 400,
        },
      });
      if (opts.withCod) {
        await prisma.codCollection.create({
          data: {
            shipmentId: shipment.id,
            vendorOrderId: vo.id,
            amountDuePaisa: vo.itemsTotalPaisa + vo.shippingPaisa,
            status: 'AWAITING',
          },
        });
      }
    }
  }

  const payment = await prisma.payment.create({
    data: {
      orderId: order.id,
      method: paymentMethod,
      amountPaisa: order.totalPaisa,
      status: paymentMethod === PAYMENT_METHOD.COD ? 'PENDING' : 'VERIFIED',
    },
  });

  return { customer, order, vendorOrders, vendorOrder: vendorOrders[0], items, item: items[0], payment };
}

/** Sandbox courier with seeded zones, mirroring prisma/seed.ts pricing. */
export async function seedCourier(opts: { rates?: Record<string, number>; noRates?: boolean; extraServices?: { code: string; base: number; perKg: number; eta: number }[] } = {}) {
  const rupees = (r: number) => r * 100;
  const zones = opts.rates ?? { 'New York': rupees(199), 'Los Angeles': rupees(219), Houston: rupees(229), ALL: rupees(249) };
  const services = [
    {
      code: 'standard',
      name: 'Standard 48h',
      etaDays: 3,
      baseRatePaisa: rupees(199),
      perKgPaisa: rupees(60),
      rates: Object.entries(zones).map(([zone, ratePaisa]) => ({ zone, ratePaisa })),
    },
    {
      code: 'express',
      name: 'Express 24h',
      etaDays: 1,
      baseRatePaisa: rupees(349),
      perKgPaisa: rupees(90),
      rates: opts.noRates ? [] : [{ zone: 'ALL', ratePaisa: rupees(349) }],
    },
    ...(opts.extraServices ?? []).map((s) => ({
      code: s.code,
      name: `Service ${s.code}`,
      etaDays: s.eta,
      baseRatePaisa: s.base,
      perKgPaisa: s.perKg,
      rates: [] as { zone: string; ratePaisa: number }[],
    })),
  ];
  return prisma.courierProvider.create({
    data: {
      code: 'SANDBOX',
      name: 'Sandbox Courier (dev only — not a real carrier)',
      active: true,
      config: JSON.stringify({ sandbox: true }),
      services: {
        create: services.map((s) => ({
          code: s.code,
          name: s.name,
          etaDays: s.etaDays,
          baseRatePaisa: s.baseRatePaisa,
          perKgPaisa: s.perKgPaisa,
          shippingRates: { create: s.rates },
        })),
      },
    },
    include: { services: { include: { shippingRates: true } } },
  });
}

export async function setSettingRaw(key: string, value: unknown) {
  await prisma.platformSetting.upsert({
    where: { key },
    update: { value: JSON.stringify(value) },
    create: { key, value: JSON.stringify(value) },
  });
}
