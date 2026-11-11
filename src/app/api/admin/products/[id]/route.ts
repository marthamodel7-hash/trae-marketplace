import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { decideProduct } from '@/lib/services/admin';

const schema = z.object({
  decision: z.enum(['PUBLISH', 'REJECT', 'ARCHIVE']),
  reason: z.string().trim().max(2000).nullish(),
});

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-product:${admin.id}`);
  const { id } = await ctx.params;
  const body = await parseBody(req, schema);
  await decideProduct(admin, id, body.decision, body.reason ?? undefined, reqIp(req));
  const msg = body.decision === 'PUBLISH' ? 'Product published.' : body.decision === 'REJECT' ? 'Product rejected.' : 'Product archived.';
  return ok({ ok: msg });
});
