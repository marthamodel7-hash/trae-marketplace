import type { Prisma } from '@prisma/client';
import { api, rateLimit, reqIp, ApiError } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { csvEscape } from '@/lib/services/admin';
import { LEDGER_TYPE } from '@/lib/enums';

const TYPES = Object.values(LEDGER_TYPE) as string[];

export const GET = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-finance-export:${admin.id}`, 10, 60_000);
  const url = new URL(req.url);
  const vendorId = url.searchParams.get('vendorId') || undefined;
  const type = url.searchParams.get('type') || undefined;
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const minRupees = Number(url.searchParams.get('minRupees') || NaN);

  if (type && !TYPES.includes(type)) throw new ApiError(422, 'Unknown ledger type.', 'BAD_TYPE');

  const where: Prisma.LedgerEntryWhereInput = {};
  if (vendorId) where.vendorId = vendorId;
  if (type) where.entryType = type;
  if (Number.isFinite(minRupees)) where.amountPaisa = { gte: Math.round(minRupees * 100) };
  if (from || to) {
    where.createdAt = {
      ...(from && !Number.isNaN(Date.parse(from)) ? { gte: new Date(from) } : {}),
      ...(to && !Number.isNaN(Date.parse(to)) ? { lte: new Date(to) } : {}),
    };
  }

  const entries = await prisma.ledgerEntry.findMany({
    where,
    include: { vendor: { select: { storeName: true, slug: true } } },
    orderBy: { createdAt: 'desc' },
    take: 5000,
  });

  await recordAudit({ actorId: admin.id, actorRole: 'ADMIN', action: 'LEDGER_EXPORTED', entityType: 'LedgerEntry', entityId: null, meta: { filters: { vendorId, type, from, to, minRupees: Number.isFinite(minRupees) ? minRupees : null }, rows: entries.length }, ip: reqIp(req) });

  const header = ['id', 'createdAt', 'vendor', 'storeSlug', 'entryType', 'direction', 'amountPaisa', 'amountRupees', 'settled', 'settleEligibleAt', 'orderId', 'vendorOrderId', 'reference', 'description'];
  const rows = entries.map((e) =>
    [
      e.id,
      e.createdAt.toISOString(),
      e.vendor.storeName,
      e.vendor.slug,
      e.entryType,
      e.direction,
      e.amountPaisa,
      (e.amountPaisa / 100).toFixed(2),
      e.settled ? 'true' : 'false',
      e.settleEligibleAt ? e.settleEligibleAt.toISOString() : '',
      e.orderId ?? '',
      e.vendorOrderId ?? '',
      e.reference ?? '',
      e.description,
    ].map(csvEscape).join(','),
  );
  const csv = [header.join(','), ...rows].join('\r\n');

  return new Response(csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="ledger-export-${new Date().toISOString().slice(0, 10)}.csv"`,
      'cache-control': 'no-store',
    },
  });
});
