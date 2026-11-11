import { z } from 'zod';
import { api, parseBody, ok } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { verifyPassword, hashPassword } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { pkPhone, password as passwordSchema } from '@/lib/validation';

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: pkPhone.optional().or(z.literal('')),
});

export const PATCH = api(async (req: Request) => {
  const user = await requireUser();
  const body = await parseBody(req, profileSchema);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { name: body.name, phone: body.phone || null },
    select: { id: true, name: true, email: true, phone: true },
  });
  return ok({ user: updated });
});

const passwordChangeSchema = z.object({ currentPassword: z.string().min(1), newPassword: passwordSchema });

export const PUT = api(async (req: Request) => {
  const user = await requireUser();
  const body = await parseBody(req, passwordChangeSchema);
  if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
    throw new ApiError(401, 'Your current password is incorrect.', 'BAD_PASSWORD');
  }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.newPassword) } });
  return ok({ updated: true });
});
