import crypto from 'node:crypto';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { api, ok, rateLimit, reqIp, ApiError } from '@/lib/api';
import { requireRole } from '@/lib/rbac';
import { ROLE } from '@/lib/enums';

export const runtime = 'nodejs';

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * POST /api/upload — public product image upload (multipart field "file").
 * Whitelisted types, 5MB cap, random server-generated filename. Returns a
 * public URL under /uploads/. Private vendor documents use a different flow.
 */
export const POST = api(async (req: Request) => {
  const user = await requireRole(ROLE.VENDOR, ROLE.ADMIN, ROLE.SUPER_ADMIN);
  rateLimit(`upload:${user.id}`, 30, 60_000);

  const form = await req.formData().catch(() => {
    throw new ApiError(400, 'Expected multipart/form-data with a "file" field.', 'BAD_FORM');
  });
  const file = form.get('file');
  if (!(file instanceof File)) throw new ApiError(400, 'Missing "file" field.', 'NO_FILE');
  const ext = MIME_EXT[file.type];
  if (!ext) throw new ApiError(415, 'Only JPG, PNG or WebP images are allowed.', 'BAD_TYPE');
  if (file.size === 0) throw new ApiError(400, 'The uploaded file is empty.', 'EMPTY_FILE');
  if (file.size > MAX_BYTES) throw new ApiError(413, 'Images must be 5 MB or smaller.', 'TOO_LARGE');

  const buf = Buffer.from(await file.arrayBuffer());
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  const dir = path.join(process.cwd(), 'public', 'uploads');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), buf, { flag: 'wx' });

  return ok({ url: `/uploads/${name}`, sizeBytes: file.size, mime: file.type }, 201);
});
