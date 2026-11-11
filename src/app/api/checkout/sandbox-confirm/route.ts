import { z } from 'zod';
import { api, parseBody, ok, rateLimit, reqIp, ApiError } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { sandboxConfirmCard } from '@/lib/services/checkout';

export const runtime = 'nodejs';

const schema = z.object({ orderNo: z.string().min(6).max(40) });

/**
 * SANDBOX card confirmation. Simulates the gateway "payment succeeded" callback
 * for CARD orders placed through the sandbox intent. Same-origin only, rate
 * limited, and clearly labeled: no real money moves — the response always
 * carries { sandbox: true }.
 */
export const POST = api(async (req: Request) => {
  // Same-origin guard: browsers send Origin on cross-origin POSTs; reject mismatches.
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (origin && host) {
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (originHost !== host) throw new ApiError(403, 'Cross-origin sandbox confirmation is not allowed.', 'CROSS_ORIGIN');
  } else if (origin || !host) {
    throw new ApiError(403, 'Sandbox confirmation requires a same-origin browser request.', 'CROSS_ORIGIN');
  }

  const user = await requireUser();
  rateLimit(`sandbox-confirm:${user.id}:${reqIp(req) ?? 'na'}`, 10, 60_000);
  const { orderNo } = await parseBody(req, schema);
  const result = await sandboxConfirmCard(user, orderNo);
  return ok({ ...result, sandbox: true });
});
