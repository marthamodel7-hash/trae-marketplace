import 'server-only';
import { prisma } from '@/lib/db';
import { PAYMENT_STATUS, PRODUCT_STATUS, RETURN_STATUS, VENDOR_STATUS, VERSION_STATUS, PAYOUT_STATUS } from '@/lib/enums';

export type PendingCounts = {
  applications: number;
  productReviews: number;
  paymentsAwaiting: number;
  returns: number;
  payouts: number;
};

/** Server-side badge counts for the admin nav. Aggregate queries only. */
export async function pendingCounts(): Promise<PendingCounts> {
  const [applications, productsPending, versionsPending, paymentsAwaiting, returns, payouts] = await Promise.all([
    prisma.vendorApplication.count({ where: { status: { in: ['PENDING', 'RESUBMITTED'] } } }),
    prisma.product.count({ where: { status: PRODUCT_STATUS.PENDING } }),
    prisma.productVersion.count({ where: { status: VERSION_STATUS.PENDING } }),
    prisma.payment.count({ where: { status: PAYMENT_STATUS.AWAITING_VERIFICATION } }),
    prisma.returnRequest.count({ where: { status: { in: [RETURN_STATUS.REQUESTED, RETURN_STATUS.UNDER_REVIEW, RETURN_STATUS.ADDITIONAL_INFO_REQUESTED] } } }),
    prisma.payoutRequest.count({ where: { status: PAYOUT_STATUS.REQUESTED } }),
  ]);
  return { applications, productReviews: productsPending + versionsPending, paymentsAwaiting, returns, payouts };
}

export function strParam(sp: Record<string, string | string[] | undefined>, key: string): string {
  const v = sp[key];
  return typeof v === 'string' ? v.trim() : '';
}

export function intParam(sp: Record<string, string | string[] | undefined>, key: string, fallback = 1): number {
  const v = Number(strParam(sp, key));
  return Number.isFinite(v) && v >= 1 ? Math.floor(v) : fallback;
}

export const PAGE_SIZE = 25;

export function pager(total: number, page: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(page, 1), pages);
  return { total, pages, page: current, skip: (current - 1) * size, take: size };
}

/** Simple pagination strip rendered as links (server component). */
export function pageHref(base: string, sp: Record<string, string>, page: number): string {
  const q = new URLSearchParams(sp);
  q.set('page', String(page));
  return `${base}?${q.toString()}`;
}

export function collectSearchParams(sp: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string' && v !== '') out[k] = v;
  return out;
}

export { VENDOR_STATUS };
