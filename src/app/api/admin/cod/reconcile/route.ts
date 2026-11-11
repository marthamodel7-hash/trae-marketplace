import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { reconcileCollections } from '@/lib/services/admin';
import { rupeesToPaisa } from '@/lib/money';

const schema = z.object({
  collectionIds: z.array(z.string().min(1)).min(1),
  courierCode: z.string().trim().min(1).max(40),
  expectedRupees: z.number().nonnegative(),
  receivedRupees: z.number().nonnegative(),
  note: z.string().trim().max(2000).nullish(),
});

/** Contract fallback: cod.reconcile lives here until agent-D's module lands. */
export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-cod:${admin.id}`);
  const body = await parseBody(req, schema);
  const expected = rupeesToPaisa(body.expectedRupees);
  const received = rupeesToPaisa(body.receivedRupees);
  const res = await reconcileCollections(admin, body.collectionIds, body.courierCode, expected, received, body.note ?? undefined, reqIp(req));
  return ok({
    ok: `Reconciliation complete. Variance Rs. ${(res.variance / 100).toLocaleString('en-PK')}. Deferred COD revenue posted for ${res.revenuePosted} sub-order(s).`,
    variancePaisa: res.variance,
    revenuePosted: res.revenuePosted,
    reconciliationId: res.id,
  });
});
