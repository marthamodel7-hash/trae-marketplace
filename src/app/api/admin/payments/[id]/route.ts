import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { rejectPayment, verifyPayment } from '@/lib/services/admin';

const schema = z.object({
  decision: z.enum(['VERIFY', 'REJECT']),
  reason: z.string().trim().max(2000).nullish(),
});

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-payment:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  if (body.decision === 'VERIFY') {
    await verifyPayment(admin, id, reqIp(req));
    return ok({ ok: 'Payment verified — order confirmed.' });
  }
  await rejectPayment(admin, id, body.reason ?? '', reqIp(req));
  return ok({ ok: 'Payment rejected — customer can resubmit.' });
});
