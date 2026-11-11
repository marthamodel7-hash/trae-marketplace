import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { formatPKR } from '@/lib/money';
import { PRODUCT_STATUS, VERSION_STATUS } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, EmptyState, Badge } from '@/components/ui/primitives';
import { AdminActionForm } from '../../_components/action-form';
import { DiffTable, type DiffCell } from '../../_components/diff';

export const dynamic = 'force-dynamic';

function cell(current: string | null, proposedRaw: unknown, has: boolean): DiffCell {
  const proposed = has ? (proposedRaw === null || proposedRaw === undefined ? null : String(proposedRaw)) : undefined;
  const changed = has && (proposed ?? '') !== (current ?? '');
  return { current, proposed, changed };
}

export default async function ProductReviewPage() {
  await requireAdminPage();

  const [pendingProducts, pendingVersions] = await Promise.all([
    prisma.product.findMany({
      where: { status: PRODUCT_STATUS.PENDING },
      include: { vendor: { select: { storeName: true, id: true } }, category: { select: { name: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1 }, variants: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.productVersion.findMany({
      where: { status: VERSION_STATUS.PENDING },
      include: { product: { include: { vendor: { select: { id: true, storeName: true } }, category: { select: { name: true } }, variants: true, images: { orderBy: { sortOrder: 'asc' } } } } },
      orderBy: { submittedAt: 'asc' },
    }),
  ]);

  const pendingVersionCatIds = pendingVersions
    .map((v) => {
      try {
        const d = JSON.parse(v.data || '{}') as Record<string, unknown>;
        return typeof d.categoryId === 'string' ? d.categoryId : null;
      } catch {
        return null;
      }
    })
    .filter((x): x is string => Boolean(x));
  const catRows = pendingVersionCatIds.length > 0 ? await prisma.category.findMany({ where: { id: { in: pendingVersionCatIds } }, select: { id: true, name: true } }) : [];
  const catNames = new Map(catRows.map((c) => [c.id, c.name]));

  return (
    <div>
      <PageHeader title="Product Review" body="New product listings awaiting first publication, plus pending edits (ProductVersions) shown as a field-by-field diff against what is live." actions={<Link href="/admin/products" className="rounded-full bg-info/15 px-4 py-2 text-sm text-info hover:bg-info/25">All products →</Link>} />

      <section className="mb-8">
        <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-faint">New listings ({pendingProducts.length})</p>
        {pendingProducts.length === 0 ? (
          <EmptyState title="No new listings pending" />
        ) : (
          <div className="space-y-3">
            {pendingProducts.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-4 rounded-card hairline bg-ink-900/70 p-4">
                {p.images[0] ? <img src={p.images[0].url} alt="" className="size-20 shrink-0 rounded object-cover hairline aspect-[4/5]" /> : <div className="size-20 shrink-0 rounded bg-ink-700" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-paper">{p.title}</p>
                  <p className="text-xs text-muted">
                    <Link href={`/admin/vendors/${p.vendor.id}`} className="hover:underline">{p.vendor.storeName}</Link> · {p.category.name} · {formatPKR(p.basePricePaisa)}
                  </p>
                  <p className="mt-1 max-w-2xl text-xs text-faint line-clamp-2">{p.description}</p>
                  <p className="mt-1 text-[11px] text-faint">{p.variants.length} variants · stock {p.variants.reduce((a, v) => a + v.stock, 0)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <AdminActionForm action={`/api/admin/products/${p.id}`} label="Approve" variant="primary" payload={{ decision: 'PUBLISH' }} confirmBody="Publish this new product to the storefront?" modalTitle="Approve listing" />
                  <AdminActionForm action={`/api/admin/products/${p.id}`} label="Reject" danger payload={{ decision: 'REJECT' }} modalTitle="Reject listing" fields={[{ kind: 'textarea', name: 'reason', label: 'Reason (vendor can resubmit)', required: true }]} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-faint">Pending edits ({pendingVersions.length})</p>
        {pendingVersions.length === 0 ? (
          <EmptyState title="No pending edits" />
        ) : (
          <div className="space-y-6">
            {pendingVersions.map((v) => {
              const proposed = JSON.parse(v.data || '{}') as Record<string, unknown>;
              const p = v.product;
              const has = (k: string) => Object.prototype.hasOwnProperty.call(proposed, k);
              const rows = [
                { label: 'Title', current: cell(p.title, proposed.title, has('title')) },
                { label: 'Description', current: cell(p.description ?? null, proposed.description, has('description')) },
                { label: 'Fabric', current: cell(p.fabric ?? null, proposed.fabric, has('fabric')) },
                { label: 'Brand label', current: cell(p.brandLabel ?? null, proposed.brandLabel, has('brandLabel')) },
                { label: 'Category', current: has('categoryId') ? cell(p.category.name, catNames.get(String(proposed.categoryId)) ?? `id ${String(proposed.categoryId)}`, true) : cell(p.category.name, undefined, false) },
                { label: 'Price', current: cell(formatPKR(p.basePricePaisa), has('pricePaisa') ? formatPKR(Number(proposed.pricePaisa)) : undefined, has('pricePaisa')) },
                { label: 'Compare-at', current: cell(p.compareAtPaisa ? formatPKR(p.compareAtPaisa) : null, has('compareAtPaisa') ? (proposed.compareAtPaisa ? formatPKR(Number(proposed.compareAtPaisa)) : 'none') : undefined, has('compareAtPaisa')) },
                { label: 'Sizes', current: cell(p.sizesCsv, has('sizes') ? (proposed.sizes as string[])?.join(',') : undefined, has('sizes')) },
                { label: 'Colors', current: cell(p.colorsCsv, has('colors') ? (proposed.colors as string[])?.join(',') : undefined, has('colors')) },
                { label: 'Images', current: cell(`${p.images.length} image(s)`, has('imageUrls') ? `${(proposed.imageUrls as string[])?.length ?? 0} image(s)` : undefined, has('imageUrls')) },
                { label: 'Variants', current: cell(`${p.variants.length} variant(s)`, has('variants') ? `${(proposed.variants as unknown[])?.length ?? 0} variant(s)` : undefined, has('variants')) },
              ];
              // stock delta preview if variants present
              const proposedVariants = Array.isArray(proposed.variants) ? (proposed.variants as { size?: string; color?: string; stock?: number }[]) : null;
              const currentStock = p.variants.reduce((a, x) => a + x.stock, 0);
              const proposedStock = proposedVariants ? proposedVariants.reduce((a, x) => a + (typeof x.stock === 'number' ? x.stock : 0), 0) : null;

              return (
                <div key={v.id} className="rounded-card hairline bg-ink-900/70 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-paper">
                        {p.title}{' '}
                        <Badge tone={v.changeType === 'NEW' ? 'signal' : 'info'}>{v.changeType}</Badge>
                      </p>
                      <p className="text-xs text-muted">
                        <Link href={`/admin/vendors/${p.vendor.id}`} className="hover:underline">{p.vendor.storeName}</Link> · submitted {v.submittedAt.toISOString().slice(0, 16).replace('T', ' ')}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <AdminActionForm action={`/api/admin/versions/${v.id}`} label="Approve changes" variant="primary" payload={{ decision: 'APPROVE' }} confirmBody="This applies the proposed snapshot to the live product and its variants atomically." modalTitle="Approve product changes" />
                      <AdminActionForm action={`/api/admin/versions/${v.id}`} label="Reject" danger payload={{ decision: 'REJECT' }} modalTitle="Reject changes" fields={[{ kind: 'textarea', name: 'reason', label: 'Reason (vendor can correct & resubmit)', required: true }]} />
                    </div>
                  </div>
                  <DiffTable rows={rows} />
                  {proposedStock !== null && (
                    <p className="mt-3 text-xs text-faint">
                      Stock impact: current {currentStock} → proposed {proposedStock} ({proposedStock - currentStock >= 0 ? '+' : ''}{proposedStock - currentStock}).
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
