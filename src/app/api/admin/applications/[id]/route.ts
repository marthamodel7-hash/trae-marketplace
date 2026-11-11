import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { decideVendorApplication } from '@/lib/services/admin';

const schema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_CORRECTIONS']),
  reason: z.string().trim().max(2000).nullish(),
});

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-app:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  await decideVendorApplication(admin, id, body.decision, body.reason ?? undefined, reqIp(req));
  return ok({ ok: body.decision === 'APPROVE' ? 'Application approved.' : body.decision === 'REJECT' ? 'Application rejected.' : 'Corrections requested.' });
});
