// Phase-2 fixture: orders, payments, shipments, ledger, payouts, returns — all
// derived through the real finance engine so dashboard numbers are consistent.
// Run after seed.ts: npx tsx prisma/seed-orders.ts
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { rupeesToPaisa } from '../src/lib/money';
import { postLedger, recordDeliveredSubOrder, resolveCommissionBps } from '../src/lib/finance-engine';
import { formatOrderNo, formatVendorOrderNo, formatReturnNo } from '../src/lib/ids';

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.order.count();
  if (existing > 0) {
    throw new Error('Order fixtures already exist. Run `npm run db:seed` first — it wipes all tables.');
  }
  const sara = await prisma.user.findUniqueOrThrow({ where: { email: 'sara@example.com' } });
  const hamza = await prisma.user.findUniqueOrThrow({ where: { email: 'hamza@example.com' } });
  const vendors = await prisma.vendorProfile.findMany({ where: { status: 'APPROVED' }, include: { user: true } });
  const published = await prisma.product.findMany({ where: { status: 'PUBLISHED' }, include: { variants: true } });

  const addrSnap = (u: typeof sara) =>
    JSON.stringify({ recipient: u.name, phone: u.phone, line1: 'House 12, Street 4, DHA Phase 5', city: 'Lahore', province: 'Punjab' });

  const seqRow = await prisma.platformSetting.findUnique({ where: { key: 'order.sequence' } });
  let seq = seqRow ? Number(JSON.parse(seqRow.value)) || 1 : 1;

  const pickVariants = (vendorSlug: string, n: number) => {
    const pool = published.filter((p) => true).flatMap((p) => p.variants.map((v) => ({ ...v, product: p })));
    const out: typeof pool = [];
    for (const item of pool) {
      if (item.product.vendorId === vendorSlug && out.length < n) out.push(item);
    }
    return out;
  };

  async function createOrder(opts: {
    customer: typeof sara;
    vendorSplits: { vendor: (typeof vendors)[number]; variants: { id: string; qty: number }[] }[];
    method: 'COD' | 'BANK_TRANSFER';
    orderStatus: string;
    paymentStatus: string;
    daysAgo: number;
  }) {
    seq += 1;
    const orderNo = formatOrderNo(seq);
    let subtotal = 0;
    let shipping = 0;
    const itemsData: Array<{
      productId: string;
      variantId: string;
      vendorId: string;
      titleSnapshot: string;
      variantLabel: string;
      unitPricePaisa: number;
      quantity: number;
      lineTotalPaisa: number;
      commissionBps: number;
    }> = [];
    const subData: Array<{
      vendor: { id: string; commissionBps: number | null };
      itemsTotal: number;
      ship: number;
    }> = [];

    for (const split of opts.vendorSplits) {
      const vendor = split.vendor;
      let itemsTotal = 0;
      for (const vref of split.variants) {
        const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: vref.id }, include: { product: true } });
        const unit = variant.product.basePricePaisa + variant.priceDeltaPaisa;
        const line = unit * vref.qty;
        itemsTotal += line;
        subtotal += line;
        const bps = await resolveCommissionBps(prisma, { commissionBps: vendor.commissionBps });
        itemsData.push({
          productId: variant.productId,
          variantId: variant.id,
          vendorId: vendor.id,
          titleSnapshot: variant.product.title,
          variantLabel: `${variant.color} / ${variant.size}`,
          unitPricePaisa: unit,
          quantity: vref.qty,
          lineTotalPaisa: line,
          commissionBps: bps,
        });
      }
      const ship = itemsTotal >= rupeesToPaisa(5000) ? 0 : rupeesToPaisa(219);
      shipping += ship;
      subData.push({ vendor, itemsTotal, ship });
    }

    const order = await prisma.order.create({
      data: {
        orderNo,
        userId: opts.customer.id,
        addressSnapshot: addrSnap(opts.customer),
        paymentMethod: opts.method,
        paymentStatus: opts.paymentStatus,
        status: opts.orderStatus,
        subtotalPaisa: subtotal,
        shippingPaisa: shipping,
        totalPaisa: subtotal + shipping,
        placedAt: new Date(Date.now() - opts.daysAgo * 864e5),
        items: { create: itemsData },
        statusEvents: {
          create: [
            { actorRole: 'SYSTEM', field: 'ORDER', fromValue: null, toValue: opts.orderStatus, createdAt: new Date(Date.now() - (opts.daysAgo - 1) * 864e5) },
          ],
        },
        payments: {
          create: [
            {
              method: opts.method,
              amountPaisa: subtotal + shipping,
              status: opts.method === 'COD' ? (opts.paymentStatus === 'COLLECTED' ? 'COLLECTED' : 'PENDING') : opts.paymentStatus === 'PAID' ? 'VERIFIED' : 'AWAITING_VERIFICATION',
              reference: opts.method === 'BANK_TRANSFER' ? `TRF-${Math.random().toString().slice(2, 10)}` : null,
            },
          ],
        },
      },
      include: { items: true },
    });

    for (const s of subData) {
      const vo = await prisma.vendorOrder.create({
        data: {
          vendorOrderNo: formatVendorOrderNo(seq * 10 + subData.indexOf(s) + 1),
          orderId: order.id,
          vendorId: s.vendor.id,
          fulfillmentStatus: opts.orderStatus === 'DELIVERED' ? 'DELIVERED' : opts.orderStatus === 'CANCELLED' ? 'CANCELLED' : 'PENDING',
          shippingPaisa: s.ship,
          itemsTotalPaisa: s.itemsTotal,
          placedAt: order.placedAt,
        },
      });
      // link vendor order items
      await prisma.vendorOrderItem.deleteMany({ where: { vendorOrderId: vo.id } });
      const ownItems = order.items.filter((oi) => oi.vendorId === s.vendor.id);
      await prisma.vendorOrderItem.createMany({ data: ownItems.map((oi) => ({ vendorOrderId: vo.id, orderItemId: oi.id, quantity: oi.quantity })) });

      if (opts.orderStatus === 'DELIVERED') {
        const deliveredAt = new Date(order.placedAt.getTime() + 2 * 864e5);
        const shipment = await prisma.shipment.create({
          data: {
            vendorOrderId: vo.id,
            providerId: (await prisma.courierProvider.findFirst({ where: { code: 'SANDBOX' } }))!.id,
            trackingCode: `SBX-SEED-${vo.vendorOrderNo}`,
            awbNo: `SANDBOX-AWB-${vo.vendorOrderNo.slice(-4)}`,
            status: 'DELIVERED',
            weightGrams: 700,
            bookedAt: order.placedAt,
            deliveredAt,
            events: {
              create: [
                { status: 'LABEL_CREATED', location: 'Lahore Hub', source: 'SANDBOX', occurredAt: order.placedAt },
                { status: 'IN_TRANSIT', location: 'Central Line-Haul', source: 'SANDBOX', occurredAt: new Date(deliveredAt.getTime() - 864e5) },
                { status: 'DELIVERED', location: 'DHA Phase 5, Lahore', source: 'SANDBOX', occurredAt: deliveredAt },
              ],
            },
          },
        });
        if (opts.method === 'COD') {
          await prisma.codCollection.create({
            data: {
              shipmentId: shipment.id,
              vendorOrderId: vo.id,
              amountDuePaisa: s.itemsTotal + s.ship,
              status: opts.paymentStatus === 'COLLECTED' ? 'RECONCILED' : 'AWAITING',
              amountCollectedPaisa: opts.paymentStatus === 'COLLECTED' ? s.itemsTotal + s.ship : null,
              netRemittedPaisa: opts.paymentStatus === 'COLLECTED' ? s.itemsTotal + s.ship - rupeesToPaisa(150) : null,
              courierDeductionPaisa: opts.paymentStatus === 'COLLECTED' ? rupeesToPaisa(150) : 0,
              remittedAt: opts.paymentStatus === 'COLLECTED' ? deliveredAt : null,
            },
          });
        }
      }
    }
    return order;
  }

  const v1 = vendors[0], v2 = vendors[1], v3 = vendors[2];
  const vv1 = pickVariants(v1.id, 2);
  const vv2 = pickVariants(v2.id, 1);
  const vv3 = pickVariants(v3.id, 1);
  const vvAll = [...vv1, ...vv2, ...vv3];
  const byVendor = (vid: string) => vvAll.filter((v) => v.product.vendorId === vid);

  // 1) Multi-vendor COD order — delivered, collections AWAITING (must NOT count as revenue)
  await createOrder({
    customer: sara,
    vendorSplits: [
      { vendor: v1, variants: byVendor(v1.id).map((v) => ({ id: v.id, qty: 2 })) },
      { vendor: v2, variants: [{ id: byVendor(v2.id)[0].id, qty: 1 }] },
    ],
    method: 'COD',
    orderStatus: 'DELIVERED',
    paymentStatus: 'UNPAID',
    daysAgo: 12,
  });

  // 2) Prepaid (bank) order — delivered, revenue posted, settled and paid out to v2
  const prepaid = await createOrder({
    customer: hamza,
    vendorSplits: [{ vendor: v2, variants: [{ id: byVendor(v2.id)[0].id, qty: 2 }] }],
    method: 'BANK_TRANSFER',
    orderStatus: 'DELIVERED',
    paymentStatus: 'PAID',
    daysAgo: 25,
  });
  for (const vo of await prisma.vendorOrder.findMany({ where: { orderId: prepaid.id } })) {
    const r = await recordDeliveredSubOrder(prisma, vo.id);
    // backdate eligibility so the payout below is legitimate
    if (r.posted) {
      await prisma.ledgerEntry.updateMany({ where: { vendorOrderId: vo.id }, data: { settleEligibleAt: new Date(Date.now() - 10 * 864e5) } });
    }
  }
  const payoutAmt = 150000;
  const pr = await prisma.payoutRequest.create({
    data: { vendorId: v2.id, amountPaisa: payoutAmt, status: 'COMPLETED', bankReference: 'HBL-TRF-99887766 (dev fixture)', createdAt: new Date(Date.now() - 9 * 864e5), decidedBy: 'admin', completedAt: new Date(Date.now() - 8 * 864e5) },
  });
  await postLedger(prisma, { vendorId: v2.id, entryType: 'PAYOUT', amountPaisa: -payoutAmt, description: 'Payout completed — HBL-TRF-99887766 (dev fixture)', payoutRequestId: pr.id, settled: true });

  // 3) Bank transfer order awaiting admin verification
  await createOrder({
    customer: sara,
    vendorSplits: [{ vendor: v3, variants: [{ id: byVendor(v3.id)[0].id, qty: 1 }] }],
    method: 'BANK_TRANSFER',
    orderStatus: 'PENDING_PAYMENT',
    paymentStatus: 'AWAITING_VERIFICATION',
    daysAgo: 1,
  });

  // 4) Confirmed prepaid order in processing (v1) — vendors see work in queue
  await createOrder({
    customer: hamza,
    vendorSplits: [{ vendor: v1, variants: [{ id: byVendor(v1.id)[0].id, qty: 1 }] }],
    method: 'BANK_TRANSFER',
    orderStatus: 'CONFIRMED',
    paymentStatus: 'PAID',
    daysAgo: 2,
  });

  // 5) Delivered COD order with a return request under review (v3)
  const retOrd = await createOrder({
    customer: sara,
    vendorSplits: [{ vendor: v3, variants: [{ id: byVendor(v3.id)[0].id, qty: 1 }] }],
    method: 'COD',
    orderStatus: 'DELIVERED',
    paymentStatus: 'UNPAID',
    daysAgo: 18,
  });
  const retVo = (await prisma.vendorOrder.findFirst({ where: { orderId: retOrd.id } }))!;
  const retItem = (await prisma.orderItem.findFirst({ where: { orderId: retOrd.id } }))!;
  await prisma.returnRequest.create({
    data: {
      returnNo: formatReturnNo(1),
      orderId: retOrd.id,
      vendorOrderId: retVo.id,
      userId: sara.id,
      status: 'REQUESTED',
      reasonCode: 'WRONG_SIZE',
      description: 'Ordered M but the fit runs small — requesting exchange or refund. (dev fixture)',
      items: { create: [{ orderItemId: retItem.id, quantity: 1, reason: 'WRONG_SIZE' }] },
    },
  });

  await prisma.platformSetting.upsert({ where: { key: 'order.sequence' }, update: { value: JSON.stringify(seq) }, create: { key: 'order.sequence', value: JSON.stringify(seq) } });

  console.log('Order fixtures created:');
  console.log('  • COD delivered, awaiting reconciliation (no revenue yet)');
  console.log('  • Prepaid delivered → ledger posted → payout completed');
  console.log('  • Bank transfer awaiting verification');
  console.log('  • Confirmed prepaid in processing');
  console.log('  • Delivered COD with open return request');
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
