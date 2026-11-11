import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp, ApiError } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { rupeesToPaisa } from '@/lib/money';

const createSchema = z.object({
  action: z.literal('CREATE'),
  providerId: z.string().min(1),
  code: z.string().trim().min(1).max(24),
  name: z.string().trim().min(1).max(60),
  etaDays: z.number().int().min(0).max(60),
  baseRateRupees: z.number().nonnegative(),
  perKgRupees: z.number().nonnegative().default(0),
});

const updateSchema = z.object({
  action: z.literal('UPDATE'),
  serviceId: z.string().min(1),
  name: z.string().trim().min(1).max(60).nullish(),
  etaDays: z.number().int().min(0).max(60).nullish(),
  baseRateRupees: z.number().nonnegative().nullish(),
  perKgRupees: z.number().nonnegative().nullish(),
});

const deleteSchema = z.object({ action: z.literal('DELETE'), serviceId: z.string().min(1) });

export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-shipping:${admin.id}`);
  const raw = await req.json().catch(() => ({}));
  const action = (raw as { action?: string }).action;

  if (action === 'CREATE') {
    const b = await parseBody(req, createSchema);
    const provider = await prisma.courierProvider.findUnique({ where: { id: b.providerId } });
    if (!provider) throw new ApiError(404, 'Provider not found.', 'NOT_FOUND');
    const svc = await prisma.courierService.create({
      data: { providerId: provider.id, code: b.code, name: b.name, etaDays: b.etaDays, baseRatePaisa: rupeesToPaisa(b.baseRateRupees), perKgPaisa: rupeesToPaisa(b.perKgRupees) },
    });
    await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'SHIPPING_SERVICE_CREATED', entityType: 'CourierService', entityId: svc.id, meta: { providerCode: provider.code, code: b.code }, ip: reqIp(req) });
    return ok({ ok: 'Service created.' });
  }
  if (action === 'UPDATE') {
    const b = await parseBody(req, updateSchema);
    const svc = await prisma.courierService.findUnique({ where: { id: b.serviceId } });
    if (!svc) throw new ApiError(404, 'Service not found.', 'NOT_FOUND');
    await prisma.courierService.update({
      where: { id: svc.id },
      data: {
        ...(b.name ? { name: b.name } : {}),
        ...(b.etaDays !== null && b.etaDays !== undefined ? { etaDays: b.etaDays } : {}),
        ...(b.baseRateRupees !== null && b.baseRateRupees !== undefined ? { baseRatePaisa: rupeesToPaisa(b.baseRateRupees) } : {}),
        ...(b.perKgRupees !== null && b.perKgRupees !== undefined ? { perKgPaisa: rupeesToPaisa(b.perKgRupees) } : {}),
      },
    });
    await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'SHIPPING_SERVICE_UPDATED', entityType: 'CourierService', entityId: svc.id, meta: b, ip: reqIp(req) });
    return ok({ ok: 'Service updated.' });
  }
  const b = await parseBody(req, deleteSchema);
  const svc = await prisma.courierService.findUnique({ where: { id: b.serviceId }, include: { _count: { select: { shippingRates: true } } } });
  if (!svc) throw new ApiError(404, 'Service not found.', 'NOT_FOUND');
  await prisma.courierService.delete({ where: { id: svc.id } });
  await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'SHIPPING_SERVICE_DELETED', entityType: 'CourierService', entityId: svc.id, meta: { ratesRemoved: svc._count.shippingRates }, ip: reqIp(req) });
  return ok({ ok: 'Service and its rates deleted.' });
});
