import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as verifyBank } from '../../app/api/admin/vendors/[id]/bank-accounts/[accountId]/verify/route';
import { POST as replyToTicket } from '../../app/api/admin/support/[id]/reply/route';
import { encryptSecret } from '../crypto';
import { notify } from '../notify';
import {
  getAdminSupportTicket,
  listAdminSupportTickets,
  replyToSupportTicket,
  verifyVendorBankAccount,
} from '../services/admin-contact';
import { makeAdmin, makeUser, makeVendor, prisma, wipe } from './fixtures';

// Keep the existing config untouched: these aliases load REAL implementations.
vi.mock('@/lib/api', () => import('../api'));
vi.mock('@/lib/rbac', () => import('../rbac'));
vi.mock('@/lib/services/admin-contact', () => import('../services/admin-contact'));
vi.mock('next/headers', () => ({ cookies: vi.fn() }));
vi.mock('../notify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../notify')>();
  return { ...actual, notify: vi.fn(actual.notify) };
});

const ORIGIN = 'http://localhost:3000';
const REPLY = 'We reviewed your request. Please check the updated payout details.';
const BANK_ACTION = 'VENDOR_BANK_ACCOUNT_VERIFIED';
const REPLY_ACTION = 'ADMIN_SUPPORT_REPLY';

async function signIn(userId: string): Promise<void> {
  const token = randomBytes(32).toString('hex');
  await prisma.session.create({
    data: { userId, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 60_000) },
  });
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => name === 'trae_session' ? { name, value: token } : undefined,
  } as Awaited<ReturnType<typeof cookies>>);
}

function post(path: string, body: unknown, origin = ORIGIN): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(body),
  });
}

async function bankFixture() {
  const admin = await makeAdmin();
  const vendor = await makeVendor();
  const oldAccount = await prisma.vendorBankAccount.create({
    data: { vendorId: vendor.profile.id, title: 'Original account', bankName: 'Original bank', iban: encryptSecret('PK00TEST0000000000000001'), isCurrent: true },
  });
  await prisma.vendorProfile.update({
    where: { id: vendor.profile.id }, data: { bankAccountTitle: oldAccount.title, bankName: oldAccount.bankName, iban: oldAccount.iban },
  });
  // Exact pending-row contract written by requestBankAccountChange.
  const account = await prisma.vendorBankAccount.create({
    data: { vendorId: vendor.profile.id, title: 'New account', bankName: 'New bank', iban: encryptSecret('PK00TEST0000000000000002'), isCurrent: false },
  });
  return { admin, ...vendor, oldAccount, account };
}

async function ticketFixture() {
  const admin = await makeAdmin();
  // Support is also available before the original actor has a vendor profile.
  const user = await makeUser('VENDOR');
  const ticket = await prisma.auditLog.create({
    data: {
      actorId: user.id, actorRole: 'VENDOR', action: 'VENDOR_SUPPORT_TICKET', entityType: 'SUPPORT_TICKET', entityId: user.id,
      meta: JSON.stringify({ subject: 'Help with my payout', message: 'Please review the payout details on my account.', storeName: user.name }),
    },
  });
  return { admin, user, ticket };
}

function verifyRequest(vendorId: string, accountId: string, body: unknown = { confirm: true }, origin = ORIGIN) {
  return verifyBank(post(`/api/admin/vendors/${vendorId}/bank-accounts/${accountId}/verify`, body, origin), {
    params: Promise.resolve({ id: vendorId, accountId }),
  });
}

function replyRequest(ticketId: string, body: unknown = { message: REPLY, idempotencyKey: randomUUID() }, origin = ORIGIN) {
  return replyToTicket(post(`/api/admin/support/${ticketId}/reply`, body, origin), { params: Promise.resolve({ id: ticketId }) });
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(cookies).mockResolvedValue({ get: () => undefined } as Awaited<ReturnType<typeof cookies>>);
  await wipe();
});
afterAll(wipe);

describe('admin bank verification (real database and route)', () => {
  it('switches the payout destination, preserves ciphertext, audits and notifies once', async () => {
    const f = await bankFixture();
    await signIn(f.admin.id);
    const response = await verifyRequest(f.profile.id, f.account.id);
    expect(response.status).toBe(200);
    const transport = await response.text();
    expect(transport).not.toContain(f.account.iban);
    expect(transport).not.toContain('PK00TEST0000000000000002');
    expect(await prisma.vendorProfile.findUniqueOrThrow({ where: { id: f.profile.id } })).toMatchObject({
      bankAccountTitle: f.account.title, bankName: f.account.bankName, iban: f.account.iban,
    });
    expect(await prisma.vendorBankAccount.findMany({ where: { vendorId: f.profile.id, isCurrent: true } })).toEqual([
      expect.objectContaining({ id: f.account.id }),
    ]);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: BANK_ACTION, entityId: f.account.id } });
    expect(audit).toMatchObject({ actorId: f.admin.id, actorRole: 'ADMIN', entityType: 'VendorBankAccount' });
    expect(JSON.parse(audit.meta!)).toMatchObject({ vendorId: f.profile.id, verifiedBy: f.admin.id, verifiedAt: expect.any(String) });
    expect(audit.meta).not.toContain(f.account.iban);
    expect(await prisma.notification.findFirstOrThrow({ where: { userId: f.user.id, type: 'BANK_CHANGE' } })).toMatchObject({ link: '/vendor/profile' });
  });

  it('treats the existing current account as a no-op without notifications or audit duplication', async () => {
    const f = await bankFixture();
    expect(await verifyVendorBankAccount(f.admin.id, f.profile.id, f.oldAccount.id)).toMatchObject({ status: 'CURRENT' });
    expect(await prisma.vendorProfile.findUniqueOrThrow({ where: { id: f.profile.id } })).toMatchObject({ iban: f.oldAccount.iban });
    expect(await prisma.auditLog.count({ where: { action: BANK_ACTION } })).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('serializes duplicate approvals and does not reactivate a superseded account on retry', async () => {
    const f = await bankFixture();
    await Promise.all([
      verifyVendorBankAccount(f.admin.id, f.profile.id, f.account.id),
      verifyVendorBankAccount(f.admin.id, f.profile.id, f.account.id),
    ]);
    expect(await prisma.auditLog.count({ where: { action: BANK_ACTION, entityId: f.account.id } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: f.user.id, type: 'BANK_CHANGE' } })).toBe(1);
    const next = await prisma.vendorBankAccount.create({
      data: { vendorId: f.profile.id, title: 'Third account', bankName: 'Third bank', iban: encryptSecret('PK00TEST0000000000000003'), isCurrent: false },
    });
    await verifyVendorBankAccount(f.admin.id, f.profile.id, next.id);
    expect(await verifyVendorBankAccount(f.admin.id, f.profile.id, f.account.id)).toMatchObject({ status: 'SUPERSEDED' });
    expect(await prisma.vendorProfile.findUniqueOrThrow({ where: { id: f.profile.id } })).toMatchObject({ iban: next.iban });
    expect(await prisma.notification.count({ where: { userId: f.user.id, type: 'BANK_CHANGE' } })).toBe(2);
  });

  it('serializes competing accounts and keeps the profile consistent with the sole current account', async () => {
    const f = await bankFixture();
    const other = await prisma.vendorBankAccount.create({
      data: { vendorId: f.profile.id, title: 'Other account', bankName: 'Other bank', iban: encryptSecret('PK00TEST0000000000000004'), isCurrent: false },
    });
    await Promise.all([
      verifyVendorBankAccount(f.admin.id, f.profile.id, f.account.id),
      verifyVendorBankAccount(f.admin.id, f.profile.id, other.id),
    ]);
    const current = await prisma.vendorBankAccount.findMany({ where: { vendorId: f.profile.id, isCurrent: true } });
    expect(current).toHaveLength(1);
    expect(await prisma.vendorProfile.findUniqueOrThrow({ where: { id: f.profile.id } })).toMatchObject({
      iban: current[0].iban, bankName: current[0].bankName, bankAccountTitle: current[0].title,
    });
  });

  it('rejects a cross-vendor account without modifying either vendor', async () => {
    const f = await bankFixture();
    const other = await makeVendor();
    await signIn(f.admin.id);
    expect((await verifyRequest(other.profile.id, f.account.id)).status).toBe(404);
    expect(await prisma.vendorBankAccount.findUniqueOrThrow({ where: { id: f.account.id } })).toMatchObject({ isCurrent: false });
    expect(await prisma.vendorProfile.findUniqueOrThrow({ where: { id: f.profile.id } })).toMatchObject({ iban: f.oldAccount.iban });
    expect(await prisma.vendorProfile.findUniqueOrThrow({ where: { id: other.profile.id } })).toMatchObject({ iban: null });
    expect(await prisma.auditLog.count({ where: { action: BANK_ACTION } })).toBe(0);
  });

  it('rolls back destination changes and audit when notification writing fails', async () => {
    const f = await bankFixture();
    vi.mocked(notify).mockRejectedValueOnce(new Error('notification write failed'));
    await expect(verifyVendorBankAccount(f.admin.id, f.profile.id, f.account.id)).rejects.toThrow('notification write failed');
    expect(await prisma.vendorProfile.findUniqueOrThrow({ where: { id: f.profile.id } })).toMatchObject({ iban: f.oldAccount.iban });
    expect(await prisma.vendorBankAccount.findUniqueOrThrow({ where: { id: f.account.id } })).toMatchObject({ isCurrent: false });
    expect(await prisma.vendorBankAccount.findUniqueOrThrow({ where: { id: f.oldAccount.id } })).toMatchObject({ isCurrent: true });
    expect(await prisma.auditLog.count({ where: { action: BANK_ACTION } })).toBe(0);
  });
});

describe('admin support inbox and replies (existing audit-row contract)', () => {
  it('lists tickets and sends a reply to the original actor, never a supplied entity/recipient ID', async () => {
    const f = await ticketFixture();
    const other = await makeUser('VENDOR');
    await prisma.auditLog.update({ where: { id: f.ticket.id }, data: { entityId: other.id } });
    expect(await listAdminSupportTickets(f.admin.id)).toMatchObject({ total: 1, tickets: [expect.objectContaining({ id: f.ticket.id, replyCount: 0 })] });
    await signIn(f.admin.id);
    const idempotencyKey = randomUUID();
    expect((await replyRequest(f.ticket.id, { message: REPLY, idempotencyKey })).status).toBe(200);
    expect(await prisma.notification.findMany()).toEqual([
      expect.objectContaining({ userId: f.user.id, type: 'SUPPORT_REPLY', body: REPLY, link: '/vendor/profile' }),
    ]);
    const reply = await prisma.auditLog.findFirstOrThrow({ where: { action: REPLY_ACTION } });
    expect(reply).toMatchObject({ actorId: f.admin.id, entityType: 'SUPPORT_TICKET', entityId: f.ticket.id });
    expect(JSON.parse(reply.meta!)).toMatchObject({ ticketId: f.ticket.id, recipientId: f.user.id, message: REPLY });
    expect(await getAdminSupportTicket(f.admin.id, f.ticket.id)).toMatchObject({
      total: 1, replies: [expect.objectContaining({ message: REPLY })],
    });
    expect(await listAdminSupportTickets(f.admin.id)).toMatchObject({ tickets: [expect.objectContaining({ replyCount: 1 })] });
  });

  it('deduplicates concurrent retries but permits a distinct follow-up reply', async () => {
    const f = await ticketFixture();
    const input = { message: REPLY, idempotencyKey: randomUUID() };
    const results = await Promise.all([
      replyToSupportTicket(f.admin.id, f.ticket.id, input),
      replyToSupportTicket(f.admin.id, f.ticket.id, input),
    ]);
    expect(results[0].id).toBe(results[1].id);
    expect(await prisma.notification.count({ where: { userId: f.user.id } })).toBe(1);
    await expect(replyToSupportTicket(f.admin.id, f.ticket.id, { ...input, message: 'Different reply' })).rejects.toMatchObject({ status: 409 });
    await replyToSupportTicket(f.admin.id, f.ticket.id, { message: 'A follow-up for the same ticket.', idempotencyKey: randomUUID() });
    expect(await prisma.auditLog.count({ where: { action: REPLY_ACTION, entityId: f.ticket.id } })).toBe(2);
  });

  it('isolates separate tickets from the same vendor and rejects non-ticket audit rows', async () => {
    const f = await ticketFixture();
    const second = await prisma.auditLog.create({ data: {
      actorId: f.user.id, action: 'VENDOR_SUPPORT_TICKET', entityType: 'SUPPORT_TICKET', entityId: f.user.id, meta: f.ticket.meta,
    } });
    const reply = await replyToSupportTicket(f.admin.id, f.ticket.id, { message: REPLY, idempotencyKey: randomUUID() });
    expect(await getAdminSupportTicket(f.admin.id, second.id)).toMatchObject({ total: 0, replies: [] });
    await expect(replyToSupportTicket(f.admin.id, reply.id, { message: REPLY, idempotencyKey: randomUUID() })).rejects.toMatchObject({ status: 404 });
  });

  it('handles malformed metadata, limits pagination, and preserves user text as text', async () => {
    const f = await ticketFixture();
    await prisma.auditLog.update({ where: { id: f.ticket.id }, data: { meta: '{invalid' } });
    const inbox = await listAdminSupportTickets(f.admin.id, 'not-a-page');
    expect(inbox).toMatchObject({ page: 1, total: 1, tickets: [expect.objectContaining({ subject: 'Unreadable support ticket', metadataValid: false })] });
    const message = '<img src=x onerror=alert(1)> Please review this literal text.';
    await prisma.auditLog.createMany({ data: Array.from({ length: 24 }, () => ({
      actorId: f.user.id, action: 'VENDOR_SUPPORT_TICKET', entityType: 'SUPPORT_TICKET', entityId: f.user.id,
      meta: JSON.stringify({ subject: 'Literal markup', message, storeName: '<script>store</script>' }),
    })) });
    const first = await listAdminSupportTickets(f.admin.id, '1');
    const second = await listAdminSupportTickets(f.admin.id, '2');
    expect(first.tickets).toHaveLength(20);
    expect(second.tickets).toHaveLength(5);
    expect(first.tickets.some((t) => t.message === message)).toBe(true);
    expect(first.tickets.some((t) => second.tickets.some((other) => other.id === t.id))).toBe(false);
    expect((await listAdminSupportTickets(f.admin.id, '9999')).page).toBe(2);
  });

  it('paginates reply history and returns null for a missing ticket', async () => {
    const f = await ticketFixture();
    await prisma.auditLog.createMany({ data: Array.from({ length: 25 }, (_, index) => ({
      actorId: f.admin.id, action: REPLY_ACTION, entityType: 'SUPPORT_TICKET', entityId: f.ticket.id,
      meta: JSON.stringify({ ticketId: f.ticket.id, message: `Reply number ${index}` }),
    })) });
    const first = await getAdminSupportTicket(f.admin.id, f.ticket.id, 1);
    const second = await getAdminSupportTicket(f.admin.id, f.ticket.id, 2);
    expect(first?.replies).toHaveLength(20);
    expect(second?.replies).toHaveLength(5);
    expect(first?.replies.some((reply) => second?.replies.some((other) => other.id === reply.id))).toBe(false);
    expect(await getAdminSupportTicket(f.admin.id, 'missing')).toBeNull();
  });

  it('refuses missing/deleted original actors rather than falling back to entityId', async () => {
    const f = await ticketFixture();
    await prisma.auditLog.update({ where: { id: f.ticket.id }, data: { actorId: null } });
    await expect(replyToSupportTicket(f.admin.id, f.ticket.id, { message: REPLY, idempotencyKey: randomUUID() })).rejects.toMatchObject({ status: 409 });
    await prisma.auditLog.update({ where: { id: f.ticket.id }, data: { actorId: f.user.id } });
    await prisma.user.update({ where: { id: f.user.id }, data: { deletedAt: new Date() } });
    await expect(replyToSupportTicket(f.admin.id, f.ticket.id, { message: REPLY, idempotencyKey: randomUUID() })).rejects.toMatchObject({ status: 409 });
    expect(await prisma.notification.count()).toBe(0);
  });

  it('rolls back the reply audit if its notification fails', async () => {
    const f = await ticketFixture();
    vi.mocked(notify).mockRejectedValueOnce(new Error('notification write failed'));
    await expect(replyToSupportTicket(f.admin.id, f.ticket.id, { message: REPLY, idempotencyKey: randomUUID() })).rejects.toThrow('notification write failed');
    expect(await prisma.auditLog.count({ where: { action: REPLY_ACTION } })).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });
});

describe('admin contact boundary protections', () => {
  it('requires a session for both APIs', async () => {
    expect((await verifyRequest('vendor', 'account')).status).toBe(401);
    expect((await replyRequest('ticket')).status).toBe(401);
  });

  it.each(['CUSTOMER', 'VENDOR'] as const)('blocks %s callers in routes and services', async (role) => {
    const user = await makeUser(role);
    await signIn(user.id);
    expect((await verifyRequest('vendor', 'account')).status).toBe(403);
    expect((await replyRequest('ticket')).status).toBe(403);
    await expect(verifyVendorBankAccount(user.id, 'vendor', 'account')).rejects.toMatchObject({ status: 403 });
    await expect(listAdminSupportTickets(user.id)).rejects.toMatchObject({ status: 403 });
    await expect(replyToSupportTicket(user.id, 'ticket', { message: REPLY, idempotencyKey: randomUUID() })).rejects.toMatchObject({ status: 403 });
  });

  it('rechecks a revoked admin and allows a super admin', async () => {
    const f = await bankFixture();
    await prisma.user.update({ where: { id: f.admin.id }, data: { role: 'VENDOR' } });
    await expect(verifyVendorBankAccount(f.admin.id, f.profile.id, f.account.id)).rejects.toMatchObject({ status: 403 });
    const superAdmin = await makeAdmin('SUPER_ADMIN');
    await signIn(superAdmin.id);
    expect((await verifyRequest(f.profile.id, f.account.id)).status).toBe(200);
    await prisma.user.update({ where: { id: superAdmin.id }, data: { status: 'SUSPENDED' } });
    expect((await replyRequest('ticket')).status).toBe(403);
  });

  it('validates confirmation, reply text, IDs, and rejects recipient injection and cross-origin posts', async () => {
    const admin = await makeAdmin();
    await signIn(admin.id);
    expect((await verifyRequest('vendor', 'account', { confirm: false })).status).toBe(422);
    expect((await verifyRequest('vendor', 'account', { confirm: true, iban: 'injected' })).status).toBe(422);
    expect((await verifyRequest('vendor', '../account')).status).toBe(422);
    for (const message of ['', '   ', 'a'.repeat(4001)]) {
      expect((await replyRequest('ticket', { message, idempotencyKey: randomUUID() })).status).toBe(422);
    }
    expect((await replyRequest('ticket', { message: REPLY, idempotencyKey: randomUUID(), recipientId: 'other' })).status).toBe(422);
    expect((await replyRequest('ticket', { message: REPLY })).status).toBe(422);
    expect((await replyRequest('ticket', undefined, 'https://attacker.example')).status).toBe(403);
    expect((await verifyRequest('vendor', 'account', { confirm: true }, 'https://attacker.example')).status).toBe(403);
    const malformed = new Request(`${ORIGIN}/api/admin/support/ticket/reply`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: '{',
    });
    expect((await replyToTicket(malformed, { params: Promise.resolve({ id: 'ticket' }) })).status).toBe(400);
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it('rate limits both mutation endpoints per admin', async () => {
    const admin = await makeAdmin();
    await signIn(admin.id);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect((await replyRequest('missing')).status).toBe(404);
      expect((await verifyRequest('missing', 'missing')).status).toBe(404);
    }
    expect((await replyRequest('missing')).status).toBe(429);
    expect((await verifyRequest('missing', 'missing')).status).toBe(429);
  });
});
