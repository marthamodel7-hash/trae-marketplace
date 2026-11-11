import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { forceVendorOrderStatus } from '@/lib/services/admin';
import { FULFILLMENT_STATUS } from '@/lib/enums';

const schema = z.object({
  status: z.enum([
    FULFILLMENT_STATUS.PENDING,
    FULFILLMENT_STATUS.PACKED,
    FULFILLMENT_STATUS.READY_FOR_DISPATCH,
    FULFILLMENT_STATUS.DISPATCHED,
    FULFILLMENT_STATUS.IN_TRANSIT,
    FULFILLMENT_STATUS.DELIVERED,
    FULFILLMENT_STATUS.EXCEPTION,
    FULFILLMENT_STATUS.RETURNED,
    FULFILLMENT_STATUS.CANCELLED,
  ]),
  note: z.string().trim().max(2000).nullish(),
});

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-suborder:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  await forceVendorOrderStatus(admin, id, body.status, body.note ?? undefined, reqIp(req));
  return ok({ ok: `Sub-order forced to ${body.status.replace(/_/g, ' ').toLowerCase()}.` });
});
