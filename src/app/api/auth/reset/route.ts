import { z } from 'zod';
import { api, parseBody, ok, rateLimit, reqIp, ApiError } from '@/lib/api';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { password as passwordSchema } from '@/lib/validation';
import { verifyResetToken } from '@/lib/services/token';

const schema = z.object({ token: z.string().min(10).max(512), password: passwordSchema });

export const POST = api(async (req: Request) => {
  rateLimit(`reset:${reqIp(req)}`, 5, 5 * 60_000);
  const body = await parseBody(req, schema);
  const payload = verifyResetToken(body.token);
  if (!payload) throw new ApiError(400, 'This reset link is invalid or has expired. Request a new one.', 'BAD_TOKEN');
  const user = await prisma.user.findUnique({ where: { email: payload.email } });
  if (!user || user.deletedAt) throw new ApiError(400, 'This reset link is invalid or has expired. Request a new one.', 'BAD_TOKEN');
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.password) } });
  // Invalidate all existing sessions for safety.
  await prisma.session.deleteMany({ where: { userId: user.id } });
  return ok({ reset: true });
});
