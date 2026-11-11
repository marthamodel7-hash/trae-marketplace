import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { createCommissionRule } from '@/lib/services/admin';

const schema = z.object({
  rateBps: z.number().int().min(0).max(5000),
  excludesShipping: z.boolean().default(true),
  effectiveFrom: z.string().trim().max(40).nullish(),
});

/** Platform commission rule. Supersedes prior active platform rule (never edits in place). */
export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-commission:${admin.id}`);
  const b = await parseBody(req, schema);
  await createCommissionRule(admin, { rateBps: b.rateBps, excludesShipping: b.excludesShipping, effectiveFrom: b.effectiveFrom ?? null, scope: 'PLATFORM' }, reqIp(req));
  return ok({ ok: `Platform commission set to ${(b.rateBps / 100).toFixed(2)}% (previous rule superseded).` });
});
