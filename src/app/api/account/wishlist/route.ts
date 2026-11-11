import { z } from 'zod';
import { api, parseBody, ok, rateLimit, reqIp } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { PUBLIC_PRODUCT_WHERE } from '@/lib/services/catalog';

export const runtime = 'nodejs';

async function getWishlist(userId: string) {
  return prisma.wishlist.upsert({ where: { userId }, update: {}, create: { userId } });
}

const schema = z.object({ productId: z.string().min(1) });

/** POST — toggle a product in the wishlist. Returns { saved: boolean }. */
export const POST = api(async (req: Request) => {
  const user = await requireUser();
  rateLimit(`wishlist:${user.id}:${reqIp(req) ?? 'na'}`, 60, 60_000);
  const { productId } = await parseBody(req, schema);
  const product = await prisma.product.findFirst({ where: { id: productId, ...PUBLIC_PRODUCT_WHERE }, select: { id: true } });
  if (!product) return ok({ saved: false });
  const wl = await getWishlist(user.id);
  const existing = await prisma.wishlistItem.findUnique({ where: { wishlistId_productId: { wishlistId: wl.id, productId } } });
  if (existing) {
    await prisma.wishlistItem.delete({ where: { id: existing.id } });
    return ok({ saved: false });
  }
  await prisma.wishlistItem.create({ data: { wishlistId: wl.id, productId } });
  return ok({ saved: true });
});

/** DELETE — remove an item. */
export const DELETE = api(async (req: Request) => {
  const user = await requireUser();
  const productId = new URL(req.url).searchParams.get('productId') ?? '';
  const wl = await prisma.wishlist.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (wl && productId) {
    await prisma.wishlistItem.deleteMany({ where: { wishlistId: wl.id, productId } });
  }
  return ok({ removed: true });
});
