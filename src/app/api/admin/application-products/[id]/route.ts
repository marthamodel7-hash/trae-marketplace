import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { moderateApplicationProduct } from '@/lib/services/admin';

const schema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_CORRECTIONS']),
  reason: z.string().trim().max(2000).nullish(),
});

/** Independent per-product moderation within a vendor application. */
export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-app-product:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  await moderateApplicationProduct(admin, id, body.decision, body.reason ?? undefined, reqIp(req));
  const msg = body.decision === 'APPROVE' ? 'Product approved.' : body.decision === 'REJECT' ? 'Product rejected.' : 'Corrections requested on product.';
  return ok({ ok: msg });
});
