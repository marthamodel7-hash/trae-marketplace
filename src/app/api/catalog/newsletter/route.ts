import { z } from 'zod';
import { api, parseBody, ok, rateLimit, reqIp } from '@/lib/api';
import { prisma } from '@/lib/db';
import { notify } from '@/lib/notify';
import { ROLE } from '@/lib/enums';

export const runtime = 'nodejs';

const schema = z.object({ email: z.string().trim().toLowerCase().email().max(120) });

/**
 * Newsletter signup. No email provider is configured in this build — the address
 * is recorded as an in-app Notification for the admin team. Nothing is "sent".
 */
export const POST = api(async (req: Request) => {
  rateLimit(`newsletter:${reqIp(req)}`, 5, 60_000);
  const { email } = await parseBody(req, schema);
  const admins = await prisma.user.findMany({
    where: { role: { in: [ROLE.ADMIN, ROLE.SUPER_ADMIN] }, deletedAt: null },
    select: { id: true },
  });
  for (const admin of admins) {
    await notify(prisma, admin.id, {
      type: 'NEWSLETTER_SIGNUP',
      title: 'Newsletter signup',
      body: `A storefront visitor registered ${email} for the newsletter. Email delivery is not configured yet.`,
    });
  }
  return ok({ recorded: true, emailDeliveryConfigured: false }, 201);
});
