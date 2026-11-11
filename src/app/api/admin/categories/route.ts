import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { createCategory, updateCategory, deleteCategory } from '@/lib/services/admin';

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  parentId: z.string().trim().max(40).nullish(),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  active: z.boolean().default(true),
  imageUrl: z.string().trim().max(500).nullish(),
});

export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-category:${admin.id}`);
  const b = await parseBody(req, createSchema);
  const cat = await createCategory(admin, { ...b, parentId: b.parentId ?? null }, reqIp(req));
  return ok({ ok: `Category "${cat.name}" created.`, id: cat.id });
});

export const PATCH = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-category:${admin.id}`);
  const b = await parseBody(
    req,
    z.object({ id: z.string().min(1), name: z.string().trim().min(1).max(60).nullish(), parentId: z.string().trim().max(40).nullish(), sortOrder: z.number().int().min(0).max(9999).nullish(), active: z.boolean().nullish(), imageUrl: z.string().trim().max(500).nullish() }),
  );
  await updateCategory(admin, b.id, { name: b.name ?? undefined, parentId: b.parentId === null ? null : b.parentId, sortOrder: b.sortOrder ?? undefined, active: b.active ?? undefined, imageUrl: b.imageUrl === undefined ? undefined : b.imageUrl }, reqIp(req));
  return ok({ ok: 'Category updated.' });
});

export const DELETE = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-category:${admin.id}`);
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return ok({ error: 'missing id' }, 400);
  await deleteCategory(admin, id, reqIp(req));
  return ok({ ok: 'Category deleted.' });
});
