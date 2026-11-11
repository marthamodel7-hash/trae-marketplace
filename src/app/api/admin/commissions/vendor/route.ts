import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { setVendorCommissionOverride } from '@/lib/services/admin';

const schema = z.object({
  vendorId: z.string().min(1),
  commissionBps: z.number().int().min(0).max(5000).nullish(),
});

/** Vendor-specific commission override stored on VendorProfile (null = platform default). */
export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-commission:${admin.id}`);
  const b = await parseBody(req, schema);
  await setVendorCommissionOverride(admin, b.vendorId, b.commissionBps === null || b.commissionBps === undefined ? null : b.commissionBps, reqIp(req));
  return ok({ ok: b.commissionBps === null || b.commissionBps === undefined ? 'Vendor now uses the platform default commission.' : `Vendor override set to ${(b.commissionBps / 100).toFixed(2)}%.` });
});
