import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { api, ApiError, ok, rateLimit } from '@/lib/api';
import { requireUser } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { notify } from '@/lib/notify';
import { PAYMENT_METHOD } from '@/lib/enums';
import { isBlobConfigured, putPrivateBlob } from '@/lib/blob';

export const runtime = 'nodejs';

const MAX_BYTES = 4 * 1024 * 1024;
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * POST /api/checkout/proof — attach (or replace) the bank-transfer payment
 * receipt for an order. Multipart fields: orderNo + file.
 * Bytes go to the private Blob store in production (storage/private/payment-proof
 * in local development) — never served publicly; admins view it through the
 * gated document streamer (services/admin.ts DOC_ENTITY_TABLES.payment).
 */
export const POST = api(async (req: Request) => {
  const user = await requireUser();
  rateLimit(`checkout-proof:${user.id}`, 10, 60_000);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(422, 'Expected multipart/form-data with "orderNo" and "file".', 'BAD_FORM');
  }
  const orderNo = String(form.get('orderNo') ?? '').trim();
  const file = form.get('file');
  if (!orderNo) throw new ApiError(422, 'Missing "orderNo".', 'NO_ORDER');
  if (!(file instanceof File)) throw new ApiError(422, 'Missing "file" image.', 'NO_FILE');

  const order = await prisma.order.findFirst({
    where: { orderNo, userId: user.id },
    include: {
      payments: { where: { method: PAYMENT_METHOD.BANK_TRANSFER }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
  if (!order) throw new ApiError(404, 'Order not found.', 'NOT_FOUND');
  const payment = order.payments[0];
  if (!payment) throw new ApiError(422, 'This order has no bank-transfer payment.', 'NO_PAYMENT');
  if (payment.status !== 'AWAITING_VERIFICATION' && payment.status !== 'REJECTED') {
    throw new ApiError(409, 'This payment no longer needs a receipt upload.', 'PAYMENT_NOT_AWAITING');
  }

  const ext = MIME_EXT[file.type];
  if (!ext) throw new ApiError(415, 'Only JPG, PNG or WebP images are allowed.', 'BAD_TYPE');
  if (file.size === 0 || file.size > MAX_BYTES) throw new ApiError(413, 'The image must be between 1 byte and 4 MB.', 'BAD_SIZE');

  const buf = Buffer.from(await file.arrayBuffer());
  const name = `${crypto.randomBytes(8).toString('hex')}.${ext}`;
  const storageKey = `payment-proof/${user.id}/${name}`;

  if (isBlobConfigured('private')) {
    await putPrivateBlob(storageKey, buf, file.type);
  } else {
    const dir = path.join(process.cwd(), 'storage', 'private', 'payment-proof', user.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, name), buf, { flag: 'wx' });
  }

  await prisma.payment.update({ where: { id: payment.id }, data: { proofKey: storageKey } });
  await notify(prisma, user.id, {
    type: 'PAYMENT_PROOF',
    title: 'Payment receipt uploaded',
    body: `We received your bank-transfer receipt for order ${order.orderNo}. Verification usually takes a working day.`,
    link: `/checkout/${encodeURIComponent(order.orderNo)}`,
  });
  return ok({ uploaded: true }, 201);
});
