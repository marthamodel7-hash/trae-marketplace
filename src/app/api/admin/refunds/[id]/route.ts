import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { completeRefund } from '@/lib/services/admin';

const schema = z.object({ bankReference: z.string().trim().max(120) });

/** Contract fallback: returns.completeRefund lives here until agent-D's module lands. */
export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-refund:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  await completeRefund(admin, id, body.bankReference, reqIp(req));
  return ok({ ok: 'Refund marked completed.' });
});
