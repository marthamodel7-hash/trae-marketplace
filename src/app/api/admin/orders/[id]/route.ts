import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { cancelOrderAsAdmin } from '@/lib/services/admin';

const schema = z.object({ action: z.literal('CANCEL'), reason: z.string().trim().max(2000).nullish() });

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-order:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  await cancelOrderAsAdmin(admin, id, body.reason ?? '', reqIp(req));
  return ok({ ok: 'Order cancelled and stock restocked.' });
});
