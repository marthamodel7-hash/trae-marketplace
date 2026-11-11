import { api, parseBody, ok, rateLimit, reqIp } from '@/lib/api';
import { prisma } from '@/lib/db';
import { loginSchema } from '@/lib/validation';
import { createSession, verifyPassword } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { completeAuthCartMerge } from '@/lib/services/cart';
import { USER_STATUS } from '@/lib/enums';

export const POST = api(async (req: Request) => {
  rateLimit(`login:${reqIp(req)}`, 10, 60_000);
  const body = await parseBody(req, loginSchema);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  // Uniform failure message — do not leak which emails exist.
  if (!user || user.deletedAt || !(await verifyPassword(body.password, user.passwordHash))) {
    throw new ApiError(401, 'Incorrect email or password.', 'BAD_CREDENTIALS');
  }
  if (user.status === USER_STATUS.SUSPENDED) throw new ApiError(403, 'Your account is suspended.', 'SUSPENDED');
  if (user.status === USER_STATUS.PENDING) throw new ApiError(403, 'Your account is awaiting review.', 'PENDING');
  await createSession(user, reqIp(req), req.headers.get('user-agent') ?? undefined);
  // Server-side guest-cart merge (trae_guest rows → user's cart, dedupe by variant).
  await completeAuthCartMerge(user);
  return ok({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});
