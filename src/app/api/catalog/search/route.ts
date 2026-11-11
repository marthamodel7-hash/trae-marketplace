import { api, ok, rateLimit, reqIp } from '@/lib/api';
import { prisma } from '@/lib/db';
import { PUBLIC_PRODUCT_WHERE } from '@/lib/services/catalog';

export const runtime = 'nodejs';

/** GET /api/catalog/search?q=… — typeahead over PUBLISHED products only. */
export const GET = api(async (req: Request) => {
  rateLimit(`search:${reqIp(req)}`, 60, 60_000);
  const q = new URL(req.url).searchParams.get('q')?.trim() ?? '';
  if (q.length < 2) return ok({ results: [] });
  const products = await prisma.product.findMany({
    where: {
      ...PUBLIC_PRODUCT_WHERE,
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { brandLabel: { contains: q, mode: 'insensitive' } },
        { vendor: { storeName: { contains: q, mode: 'insensitive' } } },
      ],
    },
    select: { slug: true, title: true, basePricePaisa: true, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } } },
    take: 8,
    orderBy: { publishedAt: 'desc' },
  });
  return ok({
    results: products.map((p) => ({
      slug: p.slug,
      title: p.title,
      basePricePaisa: p.basePricePaisa,
      image: p.images[0]?.url ?? null,
    })),
  });
});
