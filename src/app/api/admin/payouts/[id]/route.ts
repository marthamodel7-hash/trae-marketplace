import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { authorizePayout, completePayout, rejectPayout } from '@/lib/services/admin';

const schema = z.object({
  action: z.enum(['AUTHORIZE', 'COMPLETE', 'REJECT']),
  bankReference: z.string().trim().max(120).nullish(),
  reason: z.string().trim().max(2000).nullish(),
});

/** Contract fallback: payout.authorize/complete/reject live here until agent-D's module lands. */
export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-payout:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  if (body.action === 'AUTHORIZE') {
    await authorizePayout(admin, id, reqIp(req));
    return ok({ ok: 'Payout approved.' });
  }
  if (body.action === 'COMPLETE') {
    await completePayout(admin, id, body.bankReference ?? '', reqIp(req));
    return ok({ ok: 'Payout completed; debit ledger posted.' });
  }
  await rejectPayout(admin, id, body.reason ?? '', reqIp(req));
  return ok({ ok: 'Payout rejected.' });
});
