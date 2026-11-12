import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { assertContactRequest, replyToSupportTicket, supportReplySchema } from '@/lib/services/admin-contact';

export const POST = api(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const admin = await requireAdmin();
  rateLimit(`admin-support-reply:${admin.id}`);
  assertContactRequest(req);
  const body = await parseBody(req, supportReplySchema);
  const { id } = await ctx.params;
  const result = await replyToSupportTicket(admin.id, id, body, reqIp(req));
  return ok({ ok: result.alreadySent ? 'This reply was already sent.' : 'Reply sent to the vendor’s in-app notifications.', ...result });
});
