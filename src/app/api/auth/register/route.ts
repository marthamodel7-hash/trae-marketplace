import { api, parseBody, ok, rateLimit, reqIp, ApiError } from '@/lib/api';
import { prisma } from '@/lib/db';
import { registerSchema } from '@/lib/validation';
import { createSession, hashPassword } from '@/lib/auth';
import { completeAuthCartMerge } from '@/lib/services/cart';
import { ROLE, USER_STATUS } from '@/lib/enums';

export const POST = api(async (req: Request) => {
  rateLimit(`register:${reqIp(req)}`, 5, 60_000);
  const body = await parseBody(req, registerSchema);
  const exists = await prisma.user.findUnique({ where: { email: body.email } });
  if (exists) throw new ApiError(409, 'An account with this email already exists. Try signing in.', 'EMAIL_TAKEN');
  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name,
      phone: body.phone || null,
      passwordHash: await hashPassword(body.password),
      role: ROLE.CUSTOMER,
      status: USER_STATUS.ACTIVE,
    },
  });
  await createSession(user, reqIp(req), req.headers.get('user-agent') ?? undefined);
  // Guest cart (trae_guest) is merged into the new account server-side.
  await completeAuthCartMerge(user);
  return ok({ user: { id: user.id, name: user.name, email: user.email, role: user.role } }, 201);
});
