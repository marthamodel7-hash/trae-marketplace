import { api, ApiError, ok, rateLimit, reqIp } from '@/lib/api';
import { getCardGateway } from '@/lib/payments';
import { prisma } from '@/lib/db';
import { recordAudit } from '@/lib/audit';

/**
 * Payment gateway webhook receiver.
 *
 * Honesty note: no real card gateway is onboarded in Pakistan yet — the only
 * registered adapter is SANDBOX_CARD, whose verifyWebhookSignature() always
 * fails (its "valid" value is literally 'sandbox-invalid-by-design'). So every
 * real-world call here gets an honest 403. A production deployment must add a
 * gateway adapter in src/lib/payments.ts after merchant onboarding.
 *
 * Behavior: verify signature → dedupe by eventId (unique) → store raw payload.
 * Events are stored UNPROCESSED; no sandbox artifact may mark real money as
 * collected. Payment state transitions from verified events are applied by a
 * processor once a real gateway exists.
 */
export const POST = api(async (req: Request) => {
  const url = new URL(req.url);
  const provider = url.searchParams.get('provider') ?? req.headers.get('x-gateway-provider') ?? 'SANDBOX_CARD';
  rateLimit(`webhook:${provider}:${reqIp(req) ?? 'unknown'}`, 60, 60_000);

  let gateway: ReturnType<typeof getCardGateway>;
  try {
    gateway = getCardGateway(provider);
  } catch {
    throw new ApiError(422, `Card gateway "${provider}" is not onboarded — complete gateway onboarding and register an adapter.`, 'GATEWAY_NOT_CONFIGURED');
  }

  const raw = await req.text();
  const signature = req.headers.get('x-webhook-signature') ?? '';
  if (!gateway.verifyWebhookSignature(raw, signature)) {
    throw new ApiError(
      403,
      'Webhook signature verification failed. (SANDBOX gateway cannot verify real signatures — a production card gateway requires merchant onboarding in Pakistan before webhooks become trustworthy.)',
      'WEBHOOK_SIGNATURE_INVALID',
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new ApiError(400, 'Webhook body must be valid JSON.', 'BAD_JSON');
  }
  const record = payload as Record<string, unknown>;
  const eventId = String(record.id ?? record.eventId ?? '').trim();
  if (!eventId) throw new ApiError(422, 'Webhook payload is missing an event id.', 'VALIDATION');

  try {
    await prisma.paymentWebhookEvent.create({ data: { provider, eventId, payload: raw } });
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') {
      return ok({ received: true, duplicate: true }); // already processed — idempotent ack
    }
    throw e;
  }
  await recordAudit({ actorRole: 'SYSTEM', action: 'PAYMENT_WEBHOOK_RECEIVED', entityType: 'PaymentWebhookEvent', entityId: eventId, meta: { provider }, ip: reqIp(req) });
  return ok({ received: true, duplicate: false });
});
