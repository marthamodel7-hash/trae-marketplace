import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { approveProductVersion, rejectProductVersion } from '@/lib/services/admin';

const schema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().max(2000).nullish(),
});

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-version:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  if (body.decision === 'APPROVE') {
    await approveProductVersion(admin, id, reqIp(req));
    return ok({ ok: 'Changes approved and applied to the live product.' });
  }
  await rejectProductVersion(admin, id, body.reason ?? '', reqIp(req));
  return ok({ ok: 'Changes rejected — the vendor can correct and resubmit.' });
});
