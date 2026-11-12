import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { assertContactRequest, bankVerificationSchema, verifyVendorBankAccount } from '@/lib/services/admin-contact';

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string; accountId: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-bank-verification:${admin.id}`);
  assertContactRequest(req);
  await parseBody(req, bankVerificationSchema);
  const { id, accountId } = await ctx.params;
  const result = await verifyVendorBankAccount(admin.id, id, accountId, reqIp(req));
  const message = result.status === 'SUPERSEDED'
    ? 'This account was previously verified and later replaced. Current payout details are unchanged; request a new bank change to use it again.'
    : result.status === 'CURRENT'
      ? 'This account is already the current payout destination.'
      : 'Bank account verified. Payout details updated and the vendor notified.';
  return ok({ ok: message, ...result });
});
