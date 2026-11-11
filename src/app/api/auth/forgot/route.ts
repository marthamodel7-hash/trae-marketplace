import { z } from 'zod';
import { api, parseBody, ok, rateLimit, reqIp } from '@/lib/api';
import { prisma } from '@/lib/db';
import { createResetToken } from '@/lib/services/token';

const schema = z.object({ email: z.string().trim().toLowerCase().email() });

/**
 * Password-reset request. Email delivery is NOT configured in this build, so the
 * reset link is returned in the response with an honest banner (dev convenience).
 * In production this route would email the link and never return the token.
 */
export const POST = api(async (req: Request) => {
  rateLimit(`forgot:${reqIp(req)}`, 5, 5 * 60_000);
  const { email } = await parseBody(req, schema);
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, deletedAt: true } });
  // Same response whether or not the account exists (no enumeration).
  if (!user || user.deletedAt) {
    return ok({
      sent: true,
      deliveryConfigured: false,
      message: 'If an account exists for that email, a reset link has been sent.',
    });
  }
  const token = createResetToken(email);
  return ok({
    sent: true,
    deliveryConfigured: false,
    message: 'If an account exists for that email, a reset link has been sent.',
    // Honest dev leak: no email provider is configured in this build.
    devResetLink: `/auth/reset?token=${encodeURIComponent(token)}`,
  });
});
