import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { setCustomerSuspension } from '@/lib/services/admin';

const schema = z.object({ action: z.enum(['SUSPEND', 'REACTIVATE']) });

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-customer:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  await setCustomerSuspension(admin, id, body.action === 'SUSPEND', reqIp(req));
  return ok({ ok: body.action === 'SUSPEND' ? 'Customer suspended.' : 'Customer reactivated.' });
});
