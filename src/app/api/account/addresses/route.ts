import { api, parseBody, ok, ApiError } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { addressSchema } from '@/lib/validation';

export const runtime = 'nodejs';

/** GET — list the customer's saved addresses. */
export const GET = api(async () => {
  const user = await requireUser();
  const addresses = await prisma.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
  return ok({ addresses });
});

/** POST — add an address (first address becomes default). */
export const POST = api(async (req: Request) => {
  const user = await requireUser();
  const body = await parseBody(req, addressSchema);
  const count = await prisma.address.count({ where: { userId: user.id } });
  const makeDefault = body.isDefault ?? count === 0;
  if (makeDefault) await prisma.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
  const row = await prisma.address.create({
    data: {
      userId: user.id,
      label: body.label ?? null,
      recipient: body.recipient,
      phone: body.phone,
      line1: body.line1,
      line2: body.line2 ?? null,
      city: body.city,
      province: body.province,
      postalCode: body.postalCode ?? null,
      isDefault: makeDefault,
    },
  });
  return ok({ address: row }, 201);
});
