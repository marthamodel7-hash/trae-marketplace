import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminPage } from '@/lib/rbac';
import { listAdminSupportTickets } from '@/lib/services/admin-contact';
import { PageHeader } from '@/components/layout/portal-shell';
import { Badge, EmptyState } from '@/components/ui/primitives';
import { Table, Td, Tr } from '@/components/ui/table';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Vendor support' };

type SupportTicket = Awaited<ReturnType<typeof listAdminSupportTickets>>['tickets'][number];

export default async function SupportInboxPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdminPage();
  const { page } = await searchParams;
  const inbox = await listAdminSupportTickets(admin.id, page);
  return (
    <div>
      <PageHeader title="Vendor support" body="Messages submitted through vendor support. Open a ticket to reply through the sender’s in-app notifications; no email is sent." />
      <p className="mb-4 text-xs text-white/40">{inbox.total.toLocaleString()} ticket{inbox.total === 1 ? '' : 's'} · newest first</p>
      {inbox.tickets.length === 0 ? (
        <EmptyState title="No support tickets" body="Vendor support requests will appear here when submitted." />
      ) : (
        <Table head={['Ticket', 'Sender', 'Replies', 'Received', 'Action']}>
          {inbox.tickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} />)}
        </Table>
      )}
      {inbox.pages > 1 && (
        <nav aria-label="Support inbox pages" className="mt-5 flex flex-wrap items-center gap-4 text-sm text-white/60">
          {inbox.page > 1 && <Link href={`/admin/support?page=${inbox.page - 1}`} className="text-white hover:underline">Previous</Link>}
          <span>Page {inbox.page} of {inbox.pages}</span>
          {inbox.page < inbox.pages && <Link href={`/admin/support?page=${inbox.page + 1}`} className="text-white hover:underline">Next</Link>}
        </nav>
      )}
    </div>
  );
}

function TicketRow({ ticket }: { ticket: SupportTicket }) {
  return (
    <Tr>
      <Td>
        <Link href={`/admin/support/${ticket.id}`} className="break-words font-medium text-white hover:underline">{ticket.subject}</Link>
        <p className="mt-1 max-w-lg line-clamp-2 whitespace-pre-wrap break-words text-xs text-white/60">{ticket.message}</p>
        {!ticket.metadataValid && <span className="text-xs text-warning">Saved content needs review</span>}
      </Td>
      <Td>
        <p className="break-words text-white">{ticket.storeName}</p>
        <p className="mt-1 break-words text-xs text-white/40">{ticket.actor?.email ?? 'Original sender unavailable'}</p>
      </Td>
      <Td><Badge tone={ticket.replyCount ? 'info' : 'warning'}>{ticket.replyCount ? `${ticket.replyCount} sent` : 'Awaiting reply'}</Badge></Td>
      <Td className="whitespace-nowrap text-xs tabular-nums"><time dateTime={ticket.createdAt.toISOString()}>{ticket.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC</time></Td>
      <Td><Link href={`/admin/support/${ticket.id}`} className="whitespace-nowrap text-white hover:underline">View & reply</Link></Td>
    </Tr>
  );
}
