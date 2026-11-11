import { z } from 'zod';
import { api, parseBody, ok, ApiError } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { addressSchema } from '@/lib/validation';

export const runtime = 'nodejs';

type Ctx = { params: Promise<{ id: string }> };

async function ownedAddress(userId: string, id: string) {
  const row = await prisma.address.findFirst({ where: { id, userId } });
  if (!row) throw new ApiError(404, 'Address not found.', 'NOT_FOUND');
  return row;
}

/** PUT — edit an address, or toggle only the default flag (partial update). */
export const PUT = api(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const existing = await ownedAddress(user.id, id);
  const body = await parseBody(req, addressSchema.partial().extend({ isDefault: z.boolean().optional() }));
  const setDefault = body.isDefault ?? existing.isDefault;
  if (body.isDefault === true && !existing.isDefault) {
    await prisma.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
  }
  const row = await prisma.address.update({
    where: { id },
    data: {
      label: body.label !== undefined ? body.label || null : existing.label,
      recipient: body.recipient ?? existing.recipient,
      phone: body.phone ?? existing.phone,
      line1: body.line1 ?? existing.line1,
      line2: body.line2 !== undefined ? body.line2 || null : existing.line2,
      city: body.city ?? existing.city,
      province: body.province ?? existing.province,
      postalCode: body.postalCode !== undefined ? body.postalCode || null : existing.postalCode,
      isDefault: setDefault,
    },
  });
  return ok({ address: row });
});

/** DELETE — remove an address; if it was default, promote the newest one. */
export const DELETE = api(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const existing = await ownedAddress(user.id, id);
  await prisma.address.delete({ where: { id } });
  if (existing.isDefault) {
    const next = await prisma.address.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    if (next) await prisma.address.update({ where: { id: next.id }, data: { isDefault: true } });
  }
  return ok({ deleted: true });
});
