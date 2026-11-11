import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { decryptSecret } from '@/lib/crypto';
import { formatPKR } from '@/lib/money';
import { PageHeader } from '@/components/layout/portal-shell';
import { StatusPill, Badge } from '@/components/ui/primitives';
import { AdminActionForm } from '../../../_components/action-form';
import { DocViewer } from '../../../_components/doc-viewer';

export const dynamic = 'force-dynamic';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-white/5 py-2 text-sm">
      <span className="text-faint">{label}</span>
      <span className="text-right text-paper">{children}</span>
    </div>
  );
}

export default async function ApplicationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdminPage();
  const { id } = await params;

  const app = await prisma.vendorApplication.findUnique({
    where: { id },
    include: {
      vendor: {
        include: {
          user: { select: { email: true, name: true, status: true } },
          documents: true,
          _count: { select: { products: true } },
        },
      },
      reviews: { orderBy: { createdAt: 'desc' } },
      _count: { select: { reviews: true } },
    },
  });
  if (!app) notFound();

  let submitted: Record<string, unknown> = {};
  try {
    submitted = JSON.parse(app.submittedData);
  } catch {
    submitted = {};
  }

  const products = await prisma.product.findMany({
    where: { applicationId: app.id },
    include: { variants: true, images: { orderBy: { sortOrder: 'asc' }, take: 1 } },
    orderBy: { createdAt: 'asc' },
  });

  const open = app.status === 'PENDING' || app.status === 'RESUBMITTED';
  const cnic = app.vendor.cnicNumber ? (() => { try { return decryptSecret(app.vendor.cnicNumber as string); } catch { return '•• (decrypt failed)'; } })() : '—';
  const iban = app.vendor.iban ? (() => { try { return decryptSecret(app.vendor.iban as string); } catch { return '•• (decrypt failed)'; } })() : '—';

  return (
    <div>
      <div className="mb-4">
        <Link href="/admin/vendors/applications" className="text-xs text-info hover:underline">← All applications</Link>
      </div>
      <PageHeader
        title={app.vendor.storeName}
        body={`Application submitted ${app.createdAt.toISOString().slice(0, 10)} · ${app.vendor._count.products} product(s) proposed`}
        actions={<StatusPill status={app.status} />}
      />

      {open && (
        <div className="mb-6 flex flex-wrap gap-2">
          <AdminActionForm action={`/api/admin/applications/${app.id}`} label="Approve vendor" variant="primary" payload={{ decision: 'APPROVE' }} confirmBody="This approves the VENDOR only. Products stay pending and must be approved separately below. Approving the vendor also activates their login." modalTitle="Approve vendor application?" />
          <AdminActionForm action={`/api/admin/applications/${app.id}`} label="Reject" danger payload={{ decision: 'REJECT' }} modalTitle="Reject application" fields={[{ kind: 'textarea', name: 'reason', label: 'Reason (sent to applicant)', required: true }]} />
          <AdminActionForm action={`/api/admin/applications/${app.id}`} label="Request corrections" payload={{ decision: 'REQUEST_CORRECTIONS' }} modalTitle="Request corrections" fields={[{ kind: 'textarea', name: 'reason', label: 'Note — what must be fixed', required: true }]} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-card hairline bg-ink-900/70 p-5">
          <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-faint">Business & identity <span className="text-danger">(decrypted — admin only)</span></p>
          <Row label="Legal name">{app.vendor.legalName}</Row>
          <Row label="Store name">{app.vendor.storeName}</Row>
          <Row label="Slug">{app.vendor.slug}</Row>
          <Row label="Applicant email">{app.vendor.user.email}</Row>
          <Row label="Phone">{app.vendor.phone}</Row>
          <Row label="CNIC">{cnic}</Row>
          <Row label="Business address">{app.vendor.businessAddress ?? '—'}</Row>
          <Row label="Description">
            <span className="max-w-xs text-right text-xs text-muted">{(submitted.description as string) ?? app.vendor.description ?? '—'}</span>
          </Row>
        </section>

        <section className="rounded-card hairline bg-ink-900/70 p-5">
          <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-faint">Bank & settlement <span className="text-danger">(decrypted — admin only)</span></p>
          <Row label="Account title">{app.vendor.bankAccountTitle ?? '—'}</Row>
          <Row label="Bank">{app.vendor.bankName ?? '—'}</Row>
          <Row label="IBAN">{iban}</Row>

          <p className="mb-2 mt-6 text-[11px] uppercase tracking-[0.14em] text-faint">Documents ({app.vendor.documents.length})</p>
          {app.vendor.documents.length === 0 ? (
            <p className="text-sm text-warning">No documents uploaded. Required before approval if configured in Settings.</p>
          ) : (
            <div className="space-y-2">
              {app.vendor.documents.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2">
                  <Badge tone="neutral">{d.type.replace(/_/g, ' ')}</Badge>
                  <DocViewer kind="vendor" id={d.id} fileName={d.fileName} mime={d.mime} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="mt-6 rounded-card hairline bg-ink-900/70 p-5">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.14em] text-faint">Product moderation ({products.length}) — independent of vendor approval</p>
          <span className="text-xs text-faint">Approving the vendor does not publish these.</span>
        </div>
        {products.length === 0 ? (
          <p className="text-sm text-muted">No products submitted with this application.</p>
        ) : (
          <div className="space-y-3">
            {products.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-4 rounded-lg bg-ink-800/50 p-3">
                {p.images[0] ? <img src={p.images[0].url} alt="" className="size-14 shrink-0 rounded object-cover hairline aspect-[4/5]" /> : <div className="size-14 shrink-0 rounded bg-ink-700" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-paper">{p.title}</p>
                  <p className="text-xs text-muted">{formatPKR(p.basePricePaisa)} · {p.sizesCsv} · {p.colorsCsv}</p>
                  <p className="text-[11px] text-faint">{p.variants.length} variant(s) · stock {p.variants.reduce((a, v) => a + v.stock, 0)}</p>
                </div>
                <StatusPill status={p.status} />
                {p.status === 'PENDING' ? (
                  <div className="flex flex-wrap gap-2">
                    <AdminActionForm action={`/api/admin/application-products/${p.id}`} label="Approve" variant="primary" payload={{ decision: 'APPROVE' }} confirmBody="Publish this product to the storefront?" modalTitle="Approve product" />
                    <AdminActionForm action={`/api/admin/application-products/${p.id}`} label="Reject" danger payload={{ decision: 'REJECT' }} modalTitle="Reject product" fields={[{ kind: 'textarea', name: 'reason', label: 'Reason', required: true }]} />
                    <AdminActionForm action={`/api/admin/application-products/${p.id}`} label="Corrections" payload={{ decision: 'REQUEST_CORRECTIONS' }} modalTitle="Request corrections" fields={[{ kind: 'textarea', name: 'reason', label: 'Note', required: true }]} />
                  </div>
                ) : (
                  p.rejectionReason ? <span className="max-w-52 text-right text-[11px] text-danger">{p.rejectionReason}</span> : null
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {app.reviews.length > 0 && (
        <section className="mt-6 rounded-card hairline bg-ink-900/70 p-5">
          <p className="mb-3 text-[11px] uppercase tracking-[0.14em] text-faint">Decision history</p>
          <div className="space-y-2">
            {app.reviews.map((r) => (
              <div key={r.id} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2"><StatusPill status={r.action} /> {r.reason && <span className="text-muted">— {r.reason}</span>}</span>
                <span className="text-xs text-faint">{r.createdAt.toISOString().slice(0, 16).replace('T', ' ')}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <p className="mt-6 text-[11px] text-faint">Viewer: {admin.email}. All decisions on this page are audit-logged with your IP.</p>
    </div>
  );
}
