import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { adminDecideReturn } from '@/lib/services/admin';

const schema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_INFO']),
  note: z.string().trim().max(2000).nullish(),
});

/** Contract fallback: returns.adminDecideReturn lives here until agent-D's module lands. */
export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-return:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  await adminDecideReturn(admin, id, body.decision, body.note ?? undefined, reqIp(req));
  const msg = body.decision === 'APPROVE' ? 'Return approved; refund created and ledger adjusted.' : body.decision === 'REJECT' ? 'Return rejected.' : 'Info requested from customer.';
  return ok({ ok: msg });
});
