import { api, parseBody, ok, rateLimit, reqIp } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { returnRequestSchema } from '@/lib/validation';
// Domain service from lib/services/returns — enforces delivery window, quantities and evidence keys server-side.
import { createReturnRequest } from '@/lib/services/returns';

export const runtime = 'nodejs';

/** POST — create a return request for a delivered order item. */
export const POST = api(async (req: Request) => {
  const user = await requireUser();
  rateLimit(`returns:${user.id}:${reqIp(req) ?? 'na'}`, 10, 60_000);
  const body = await parseBody(req, returnRequestSchema);
  const created = await createReturnRequest(user.id, body);
  return ok({ returnNo: created.returnNo, id: created.id }, 201);
});
