import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp, ApiError } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { registeredCouriers } from '@/lib/courier';

const schema = z.object({
  name: z.string().trim().min(2).max(80).nullish(),
  active: z.boolean().nullish(),
});

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-courier:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  const provider = await prisma.courierProvider.findUnique({ where: { id } });
  if (!provider) throw new ApiError(404, 'Provider not found.', 'NOT_FOUND');
  const adapterConfigured = registeredCouriers().includes(provider.code);
  if (body.active === true && !adapterConfigured) {
    throw new ApiError(409, `No adapter is registered for ${provider.code}. Activate after implementing credentials in src/lib/courier.ts.`, 'ADAPTER_MISSING');
  }
  const updated = await prisma.courierProvider.update({
    where: { id },
    data: {
      ...(body.name ? { name: body.name } : {}),
      ...(body.active !== null && body.active !== undefined ? { active: body.active } : {}),
    },
  });
  await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'COURIER_PROVIDER_UPDATED', entityType: 'CourierProvider', entityId: id, meta: { code: provider.code, active: updated.active }, ip: reqIp(req) });
  return ok({ ok: 'Provider updated.' });
});
