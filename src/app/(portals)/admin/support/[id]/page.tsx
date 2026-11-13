import { randomUUID } from 'node:crypto';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/rbac';
import { getAdminSupportTicket } from '@/lib/services/admin-contact';
import { PageHeader } from '@/components/layout/portal-shell';
import { EmptyState } from '@/components/ui/primitives';
import { AdminActionForm } from '../../_components/action-form';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Support ticket' };

type SupportDetail = NonNullable<Awaited<ReturnType<typeof getAdminSupportTicket>>>;

export default async function SupportTicketPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminPage();
  const { id } = await params;
  const { page } = await searchParams;
  const detail = await getAdminSupportTicket(admin.id, id, page);
  if (!detail) notFound();
  const idempotencyKey = randomUUID();
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/admin/support" className="mb-4 inline-block text-xs text-white hover:underline">Back to support inbox</Link>
      <PageHeader title="Support ticket" body={`Ticket ${detail.ticket.id}`} />
      <TicketMessage ticket={detail.ticket} />
      <section aria-labelledby="reply-heading" className="mt-6 rounded-card hairline bg-white/[0.02] p-5">
        <h2 id="reply-heading" className="font-display text-lg uppercase tracking-tight text-white text-white">Reply to the sender</h2>
        <p className="mb-4 mt-2 text-sm text-white/60">Replies appear in the original sender’s notifications on their vendor profile. No email is sent.</p>
        {detail.ticket.canReply ? (
          <AdminActionForm
            key={idempotencyKey}
            action={`/api/admin/support/${detail.ticket.id}/reply`}
            label="Send reply"
            variant="primary"
            payload={{ idempotencyKey }}
            modalTitle="Reply to support ticket"
            confirmBody={`Send an in-app reply to ${detail.ticket.actor?.name ?? 'the original sender'} about “${detail.ticket.subject}”.`}
            fields={[{ kind: 'textarea', name: 'message', label: 'Reply message', required: true, hint: '1–4,000 characte$The vendor receives this text in their notifications.' }]}
          />
        ) : <p className="text-sm text-warning">The original sender is unavailable. Replies are disabled rather than sent to a different account.</p>}
      </section>
      <ReplyHistory detail={detail} />
    </div>
  );
}

function TicketMessage({ ticket }: { ticket: SupportDetail['ticket'] }) {
  return (
    <section aria-labelledby="ticket-subject" className="rounded-card hairline bg-white/[0.02] p-5">
      <h2 id="ticket-subject" className="break-words font-display text-xl uppercase tracking-tight text-white text-white">{ticket.subject}</h2>
      <p className="mt-2 break-words text-sm text-white/60">{ticket.storeName} · {ticket.actor?.name ?? 'Unknown sender'} · {ticket.actor?.email ?? 'Email unavailable'}</p>
      <time dateTime={ticket.createdAt.toISOString()} className="mt-1 block text-xs text-white/40">{ticket.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC</time>
      {!ticket.metadataValid && <p className="mt-3 text-sm text-warning">The original audit record has invalid or missing message content.</p>}
      <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-white">{ticket.message}</p>
    </section>
  );
}

function ReplyHistory({ detail }: { detail: SupportDetail }) {
  return (
    <section aria-labelledby="reply-history-heading" className="mt-8">
      <h2 id="reply-history-heading" className="mb-4 font-display text-lg uppercase tracking-tight text-white text-white">Sent replies ({detail.total})</h2>
      <p className="mb-4 text-xs text-white/40">Newest first. Sent replies are audit records and cannot be edited here.</p>
      {detail.replies.length === 0 ? <EmptyState title="No replies yet" body="Use Send reply to respond to this ticket." /> : (
        <ol className="space-y-3">
          {detail.replies.map((reply) => (
            <li key={reply.id} className="rounded-card hairline bg-white/[0.02] p-4">
              <p className="text-xs text-white/60">{reply.author} · <time dateTime={reply.createdAt.toISOString()}>{reply.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC</time></p>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-white">{reply.message}</p>
            </li>
          ))}
        </ol>
      )}
      {detail.pages > 1 && (
        <nav aria-label="Support reply pages" className="mt-5 flex flex-wrap items-center gap-4 text-sm text-white/60">
          {detail.page > 1 && <Link href={`/admin/support/${detail.ticket.id}?page=${detail.page - 1}`} className="text-white hover:underline">Previous</Link>}
          <span>Page {detail.page} of {detail.pages}</span>
          {detail.page < detail.pages && <Link href={`/admin/support/${detail.ticket.id}?page=${detail.page + 1}`} className="text-white hover:underline">Next</Link>}
        </nav>
      )}
    </section>
  );
}
