import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp, ApiError } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { registeredCouriers } from '@/lib/courier';

const schema = z.object({
  code: z.string().trim().min(2).max(24).regex(/^[A-Z0-9_]+$/, 'Uppercase letters, digits and underscores only'),
  name: z.string().trim().min(2).max(80),
  active: z.boolean().default(false),
  config: z.record(z.string(), z.unknown()).default({}),
});

/**
 * Courier registry management (admin/couriers page).
 * Only codes with a registered adapter in src/lib/courier.ts can actually book/sync.
 */
export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-courier:${admin.id}`);
  const body = await parseBody(req, schema);
  const adapterAvailable = registeredCouriers().includes(body.code);
  const existing = await prisma.courierProvider.findUnique({ where: { code: body.code } });
  if (existing) throw new ApiError(409, 'A provider with this code already exists.', 'DUPLICATE');
  const provider = await prisma.courierProvider.create({
    data: {
      code: body.code,
      name: body.name,
      active: body.active && adapterAvailable ? true : false,
      config: JSON.stringify({ ...body.config, adapterConfigured: adapterAvailable, sandbox: adapterAvailable && body.code === 'SANDBOX' }),
    },
  });
  await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'COURIER_PROVIDER_CREATED', entityType: 'CourierProvider', entityId: provider.id, meta: { code: body.code, adapterConfigured: adapterAvailable }, ip: reqIp(req) });
  return ok({
    ok: adapterAvailable ? `Provider ${body.code} created (adapter registered).` : `Provider ${body.code} saved — but no adapter is registered in src/lib/courier.ts, so booking/tracking will NOT work until credentials + adapter land.`,
    adapterConfigured: adapterAvailable,
  });
});
