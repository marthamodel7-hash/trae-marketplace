import { api, parseBody, ok, rateLimit, reqIp } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { checkoutSchema } from '@/lib/validation';
import { placeOrder } from '@/lib/services/checkout';

export const runtime = 'nodejs';

export const POST = api(async (req: Request) => {
  const user = await requireUser();
  rateLimit(`checkout:${user.id}:${reqIp(req) ?? 'na'}`, 10, 60_000);
  const body = await parseBody(req, checkoutSchema);
  const result = await placeOrder(user, body);
  return ok(result, result.duplicate ? 200 : 201);
});
