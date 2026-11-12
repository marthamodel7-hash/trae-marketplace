import { api, ok, rateLimit } from '@/lib/api';
import { requireRole } from '@/lib/rbac';
import { ROLE } from '@/lib/enums';
import { savePublicImage } from '@/lib/services/vendor';

export const runtime = 'nodejs';

/**
 * POST /api/upload — public product image upload (multipart field "file").
 * Images go to Vercel Blob when configured, otherwise to public/uploads in
 * local development. Returns the public URL to persist on the product.
 */
export const POST = api(async (req: Request) => {
  const user = await requireRole(ROLE.VENDOR, ROLE.ADMIN, ROLE.SUPER_ADMIN);
  rateLimit(`upload:${user.id}`, 30, 60_000);

  const { url, sizeBytes, mime } = await savePublicImage(req);
  return ok({ url, sizeBytes, mime }, 201);
});
