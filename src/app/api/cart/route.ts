import { cookies } from 'next/headers';
import { api, parseBody, ok, ApiError } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { loadCartForRequest, GUEST_COOKIE } from '@/lib/services/cart';
import { cartAddSchema } from '@/lib/validation';
import { PRODUCT_STATUS, VENDOR_STATUS } from '@/lib/enums';

export const runtime = 'nodejs';

async function setGuestCookieIfNeeded(token: string | null) {
  if (!token) return;
  const jar = await cookies();
  jar.set(GUEST_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 90,
  });
}

function payload(lines: Awaited<ReturnType<typeof loadCartForRequest>>['lines']) {
  return {
    lines,
    subtotalPaisa: lines.reduce((a, l) => a + l.unitPricePaisa * l.quantity, 0),
    count: lines.reduce((a, l) => a + l.quantity, 0),
  };
}

/** GET /api/cart — authoritative server cart (guest via trae_guest, else user). */
export const GET = api(async () => {
  const user = await getCurrentUser();
  const { lines, guestTokenIssued } = await loadCartForRequest(user);
  await setGuestCookieIfNeeded(guestTokenIssued);
  return ok(payload(lines));
});

/** POST /api/cart — add a variant; price/stock validated server-side. */
export const POST = api(async (req: Request) => {
  const body = await parseBody(req, cartAddSchema);
  const user = await getCurrentUser();
  const { cartId, lines, guestTokenIssued } = await loadCartForRequest(user);
  await setGuestCookieIfNeeded(guestTokenIssued);

  const variant = await prisma.productVariant.findUnique({
    where: { id: body.variantId },
    include: { product: { include: { vendor: { select: { status: true } } } } },
  });
  if (!variant || !variant.active) throw new ApiError(404, 'That option is no longer available.', 'VARIANT_GONE');
  if (variant.product.status !== PRODUCT_STATUS.PUBLISHED || variant.product.vendor.status !== VENDOR_STATUS.APPROVED) {
    throw new ApiError(410, 'That product is no longer sold.', 'PRODUCT_GONE');
  }

  const existing = lines.find((l) => l.variantId === body.variantId);
  const targetQty = Math.min((existing?.quantity ?? 0) + body.quantity, variant.stock);
  if (targetQty < 1) throw new ApiError(422, 'This item is out of stock.', 'OUT_OF_STOCK');

  await prisma.cartItem.upsert({
    where: { cartId_variantId: { cartId, variantId: variant.id } },
    update: { quantity: targetQty },
    create: { cartId, variantId: variant.id, productId: variant.productId, quantity: targetQty },
  });

  const after = await loadCartForRequest(user);
  return ok(payload(after.lines), 201);
});

/** PUT /api/cart — set quantity for a variant (stock-capped server-side). */
export const PUT = api(async (req: Request) => {
  const body = await parseBody(req, cartAddSchema);
  const user = await getCurrentUser();
  const { cartId } = await loadCartForRequest(user);
  const item = await prisma.cartItem.findUnique({
    where: { cartId_variantId: { cartId, variantId: body.variantId } },
  });
  if (!item) throw new ApiError(404, 'Item is not in your cart.', 'NOT_IN_CART');
  // CartItem has no `variant` relation — stock is read from ProductVariant directly.
  const variant = await prisma.productVariant.findUnique({ where: { id: item.variantId }, select: { stock: true } });
  const stock = variant?.stock ?? 0;
  if (stock < 1) {
    await prisma.cartItem.delete({ where: { id: item.id } });
    throw new ApiError(422, 'This item just went out of stock.', 'OUT_OF_STOCK');
  }
  const qty = Math.max(1, Math.min(body.quantity, stock));
  await prisma.cartItem.update({ where: { id: item.id }, data: { quantity: qty } });
  const after = await loadCartForRequest(user);
  return ok(payload(after.lines));
});

/** DELETE /api/cart?variantId=… — remove one line (omit variantId to clear all). */
export const DELETE = api(async (req: Request) => {
  const user = await getCurrentUser();
  const { cartId } = await loadCartForRequest(user);
  const variantId = new URL(req.url).searchParams.get('variantId');
  if (variantId) await prisma.cartItem.deleteMany({ where: { cartId, variantId } });
  else await prisma.cartItem.deleteMany({ where: { cartId } });
  const after = await loadCartForRequest(user);
  return ok(payload(after.lines));
});
