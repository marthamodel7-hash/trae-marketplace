import { api, rateLimit, reqIp, ApiError } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { recordAudit } from '@/lib/audit';
import { getAdminDocument, type AdminDocKind } from '@/lib/services/admin';

const KINDS: AdminDocKind[] = ['vendor', 'payment', 'return'];

export const GET = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-doc:${admin.id}`, 120, 60_000);
  const url = new URL(req.url);
  const id = url.pathname.split('/').filter(Boolean).pop() ?? '';
  const kind = url.searchParams.get('kind');
  if (!kind || !KINDS.includes(kind as AdminDocKind)) throw new ApiError(400, 'Invalid document kind.', 'BAD_KIND');

  const doc = await getAdminDocument(kind as AdminDocKind, id);
  await recordAudit({
    actorId: admin.id,
    actorRole: 'ADMIN',
    action: 'DOCUMENT_VIEWED',
    entityType: kind === 'vendor' ? 'VendorDocument' : kind === 'payment' ? 'Payment' : 'ReturnEvidence',
    entityId: id,
    meta: { fileName: doc.fileName },
    ip: reqIp(req) ?? null,
  });

  return new Response(new Uint8Array(doc.buffer), {
    status: 200,
    headers: {
      'content-type': doc.mime,
      'content-disposition': `inline; filename="${doc.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
      'cache-control': 'no-store',
    },
  });
});
