import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp, ApiError } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { rupeesToPaisa } from '@/lib/money';

const upsertSchema = z.object({
  action: z.enum(['UPSERT', 'DELETE']).default('UPSERT'),
  rateId: z.string().min(1).nullish(),
  serviceId: z.string().min(1).nullish(),
  zone: z.string().trim().max(60).nullish(),
  rateRupees: z.number().nonnegative().nullish(),
  freeOverRupees: z.number().nonnegative().nullish(),
});

export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-shipping:${admin.id}`);
  const b = await parseBody(req, upsertSchema);

  if (b.action === 'DELETE') {
    if (!b.rateId) throw new ApiError(422, 'rateId required.', 'BAD_REQUEST');
    const rate = await prisma.shippingRate.findUnique({ where: { id: b.rateId } });
    if (!rate) throw new ApiError(404, 'Rate not found.', 'NOT_FOUND');
    await prisma.shippingRate.delete({ where: { id: rate.id } });
    await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'SHIPPING_RATE_DELETED', entityType: 'ShippingRate', entityId: rate.id, meta: { zone: rate.zone }, ip: reqIp(req) });
    return ok({ ok: 'Rate deleted.' });
  }

  if (!b.serviceId || !b.zone || b.rateRupees === null || b.rateRupees === undefined) {
    throw new ApiError(422, 'serviceId, zone and rateRupees are required.', 'BAD_REQUEST');
  }
  const service = await prisma.courierService.findUnique({ where: { id: b.serviceId }, include: { provider: { select: { code: true } } } });
  if (!service) throw new ApiError(404, 'Service not found.', 'NOT_FOUND');
  const ratePaisa = rupeesToPaisa(b.rateRupees);
  const freeOver = b.freeOverRupees === null || b.freeOverRupees === undefined ? null : rupeesToPaisa(b.freeOverRupees);
  const existing = await prisma.shippingRate.findUnique({ where: { serviceId_zone: { serviceId: service.id, zone: b.zone } } });
  const saved = existing
    ? await prisma.shippingRate.update({ where: { id: existing.id }, data: { ratePaisa, freeOverPaisa: freeOver } })
    : await prisma.shippingRate.create({ data: { serviceId: service.id, zone: b.zone, ratePaisa, freeOverPaisa: freeOver } });
  await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'SHIPPING_RATE_UPSERTED', entityType: 'ShippingRate', entityId: saved.id, meta: { serviceCode: service.code, providerCode: service.provider.code, zone: b.zone, ratePaisa, freeOverPaisa: freeOver }, ip: reqIp(req) });
  return ok({ ok: existing ? 'Rate updated.' : 'Rate created.' });
});
