import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { recordCollection } from '@/lib/services/admin';
import { rupeesToPaisa } from '@/lib/money';

const schema = z.object({
  courierCode: z.string().trim().min(1).max(40),
  shipmentId: z.string().trim().min(1),
  collectedRupees: z.number().nonnegative(),
  deductionRupees: z.number().nonnegative().default(0),
});

/** Contract fallback: cod.recordCollection lives here until agent-D's module lands. */
export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-cod:${admin.id}`);
  const body = await parseBody(req, schema);
  const collectedPaisa = rupeesToPaisa(body.collectedRupees);
  const deductionPaisa = rupeesToPaisa(body.deductionRupees);
  await recordCollection(body.courierCode, body.shipmentId, collectedPaisa, deductionPaisa, admin, reqIp(req));
  return ok({ ok: 'COD collection recorded.' });
});
