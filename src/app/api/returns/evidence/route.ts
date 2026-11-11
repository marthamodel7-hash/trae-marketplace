import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { api, ApiError, ok, rateLimit } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { shortId } from '@/lib/ids';

/**
 * Customer evidence upload for return requests (photos of the item/defect).
 * Multipart POST, field name "files" (≤ 6 files, ≤ 5 MB each).
 * Stored under storage/private/return-evidence/<userId>/ — never served
 * publicly. The returned keys are what `returns.createReturnRequest` accepts
 * (validated against the same pattern) and admins view via a gated route.
 */
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 6;
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const POST = api(async (req: Request) => {
  const user = await requireUser();
  rateLimit(`return-evidence:${user.id}`, 20, 60_000);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(422, 'Expected multipart/form-data with "files".', 'BAD_FORM');
  }
  const files = form.getAll('files').filter((f): f is File => f instanceof File);
  if (files.length === 0) throw new ApiError(422, 'Attach at least one image.', 'NO_FILES');
  if (files.length > MAX_FILES) throw new ApiError(422, `At most ${MAX_FILES} evidence images per request.`, 'TOO_MANY_FILES');

  const dir = path.join(process.cwd(), 'storage', 'private', 'return-evidence', user.id);
  await mkdir(dir, { recursive: true });

  const keys: string[] = [];
  for (const file of files) {
    const ext = MIME_EXT[file.type];
    if (!ext) throw new ApiError(422, `Unsupported image type "${file.type || 'unknown'}". Use JPEG, PNG or WebP.`, 'BAD_MIME');
    if (file.size === 0 || file.size > MAX_BYTES) throw new ApiError(422, 'Each image must be between 1 byte and 5 MB.', 'BAD_SIZE');
    const name = `${shortId(8)}.${ext}`;
    // user.id is a server-generated cuid; name is hex — no traversal surface.
    await writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
    keys.push(`return-evidence/${user.id}/${name}`);
  }
  return ok({ keys });
});
