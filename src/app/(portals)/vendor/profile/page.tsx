import type { Metadata } from 'next';
import { prisma } from '@/lib/db';
import { ROLE, VENDOR_STATUS } from '@/lib/enums';
import { PageHeader } from '@/components/layout/portal-shell';
import { Badge, StatusPill } from '@/components/ui/primitives';
import { Table, Tr, Td } from '@/components/ui/table';
import { vendorWorkspaceGuard, listSupportTickets } from '@/lib/services/vendor';
import { PasswordChangeForm, ProfileEditForm } from '../_components/profile-forms';
import NotificationList from '../_components/notification-list';
import SupportTicketForm from '../_components/support-ticket-form';

export const metadata: Metadata = { title: 'Profile' };

export default async function VendorProfilePage() {
  const { user, profile } = await vendorWorkspaceGuard();
  const [notifications, tickets] = await Promise.all([
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
    listSupportTickets(user.id),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <div>
        <PageHeader title="Profile" body="Your account, notifications and the honest support channel." />
      </div>

      <section className="rounded-card hairline bg-ink-900/60 p-6">
        <h2 className="font-display text-lg text-paper">Account & store</h2>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-faint">Email (sign-in)</dt>
            <dd className="text-paper sm:mt-0.5">{user.email}</dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-faint">Vendor status</dt>
            <dd className="sm:mt-0.5">
              <StatusPill status={profile.status} />
              {profile.status === VENDOR_STATUS.CORRECTIONS_REQUESTED && <Badge tone="warning">corrections open</Badge>}
            </dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-faint">Store name</dt>
            <dd className="text-paper sm:mt-0.5">{profile.storeName}</dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-faint">Public page</dt>
            <dd className="sm:mt-0.5">
              <a href={`/store/${profile.slug}`} className="text-signal hover:underline">
                /store/{profile.slug} ↗
              </a>
            </dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-faint">CNIC</dt>
            <dd className="font-mono text-xs text-muted sm:mt-0.5">•••••-•••••••-• (encrypted)</dd>
          </div>
          <div className="flex justify-between gap-3 sm:block">
            <dt className="text-faint">Commission rate</dt>
            <dd className="text-paper sm:mt-0.5">{profile.commissionBps != null ? `${profile.commissionBps / 100}% (vendor-specific)` : 'platform default'}</dd>
          </div>
        </dl>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-card hairline bg-ink-900/60 p-6">
          <h2 className="font-display text-lg text-paper">Contact details</h2>
          <div className="mt-4">
            <ProfileEditForm initialName={user.name} initialPhone={user.phone ?? ''} />
          </div>
        </section>
        <section className="rounded-card hairline bg-ink-900/60 p-6">
          <h2 className="font-display text-lg text-paper">Change password</h2>
          <p className="mt-1 text-xs text-faint">Verified against your current hash before replacement.</p>
          <div className="mt-4">
            <PasswordChangeForm />
          </div>
        </section>
      </div>

      <section>
        <h2 className="mb-4 font-display text-lg text-paper">Notifications</h2>
        <NotificationList
          items={notifications.map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, createdAt: n.createdAt.toISOString(), unread: !n.readAt }))}
        />
      </section>

      <section>
        <h2 className="mb-4 font-display text-lg text-paper">Support</h2>
        <SupportTicketForm />
        {tickets.length > 0 && (
          <div className="mt-6">
            <p className="mb-2 text-xs uppercase tracking-wider text-faint">Your sent messages</p>
            <Table head={['When', 'Subject', 'Message']}>
              {tickets.map((t) => {
                const meta = (t.meta ? (JSON.parse(t.meta) as { subject?: string; message?: string }) : {}) as { subject?: string; message?: string };
                return (
                  <Tr key={t.id}>
                    <Td className="whitespace-nowrap text-xs">{t.createdAt.toISOString().slice(0, 16).replace('T', ' ')}</Td>
                    <Td className="text-paper">{meta.subject ?? '—'}</Td>
                    <Td className="max-w-md truncate text-xs">{meta.message ?? ''}</Td>
                  </Tr>
                );
              })}
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
