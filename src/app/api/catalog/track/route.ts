import { z } from 'zod';
import { api, ok, rateLimit, reqIp } from '@/lib/api';
import { prisma } from '@/lib/db';

export const runtime = 'nodejs';

const schema = z.object({ orderNo: z.string().trim().min(6).max(40), email: z.string().trim().toLowerCase().email() });

/**
 * Public order tracking. Requires BOTH the order number and the placing
 * account's email — knowing one is not enough. Returns only shipment-status
 * level information.
 */
export const GET = api(async (req: Request) => {
  rateLimit(`track:${reqIp(req)}`, 20, 60_000);
  const params = new URL(req.url).searchParams;
  const parsed = schema.safeParse({ orderNo: params.get('orderNo') ?? '', email: params.get('email') ?? '' });
  if (!parsed.success) {
    return ok({ found: false, message: 'Enter a valid order number (e.g. TRD-2026-000001) and the email used at checkout.' });
  }
  const order = await prisma.order.findFirst({
    where: { orderNo: parsed.data.orderNo, user: { email: parsed.data.email } },
    select: {
      id: true,
      orderNo: true,
      status: true,
      paymentStatus: true,
      paymentMethod: true,
      placedAt: true,
      subOrders: {
        select: {
          vendorOrderNo: true,
          fulfillmentStatus: true,
          vendor: { select: { storeName: true } },
          shipments: {
            orderBy: { bookedAt: 'desc' },
            take: 1,
            select: { status: true, awbNo: true, provider: { select: { name: true } }, events: { orderBy: { occurredAt: 'desc' }, take: 5, select: { status: true, note: true, location: true, occurredAt: true, source: true } } },
          },
          // VendorOrderItem links to OrderItem only via the scalar orderItemId.
          items: { select: { orderItemId: true } },
        },
      },
    },
  });
  if (!order) return ok({ found: false, message: 'No order matches that number and email.' });

  const orderItemIds = [...new Set(order.subOrders.flatMap((vo) => vo.items.map((i) => i.orderItemId)))];
  const orderItems = orderItemIds.length
    ? await prisma.orderItem.findMany({
        where: { id: { in: orderItemIds }, orderId: order.id },
        select: { id: true, titleSnapshot: true, quantity: true, variantLabel: true },
      })
    : [];
  const oiById = new Map(orderItems.map((oi) => [oi.id, oi]));

  return ok({
    found: true,
    order: {
      orderNo: order.orderNo,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      placedAt: order.placedAt,
      subOrders: order.subOrders.map((vo) => ({
        vendorOrderNo: vo.vendorOrderNo,
        fulfillmentStatus: vo.fulfillmentStatus,
        vendor: vo.vendor,
        shipments: vo.shipments,
        items: vo.items.map((i) => ({ orderItem: oiById.get(i.orderItemId) ?? null })),
      })),
    },
  });
});
