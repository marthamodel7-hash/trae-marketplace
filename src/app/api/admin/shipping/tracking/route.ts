import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { addManualTrackingEvent, syncTrackingSandbox } from '@/lib/services/admin';
import { SHIPMENT_STATUS } from '@/lib/enums';

const schema = z.object({
  action: z.enum(['ADD_EVENT', 'SYNC_SANDBOX']),
  shipmentId: z.string().min(1),
  status: z.enum([
    SHIPMENT_STATUS.LABEL_CREATED,
    SHIPMENT_STATUS.PICKED_UP,
    SHIPMENT_STATUS.IN_TRANSIT,
    SHIPMENT_STATUS.OUT_FOR_DELIVERY,
    SHIPMENT_STATUS.DELIVERED,
    SHIPMENT_STATUS.FAILED_DELIVERY,
    SHIPMENT_STATUS.RETURNED_TO_SENDER,
    SHIPMENT_STATUS.EXCEPTION,
  ]).nullish(),
  location: z.string().trim().max(80).nullish(),
  note: z.string().trim().max(500).nullish(),
});

export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-shipping:${admin.id}`);
  const b = await parseBody(req, schema);
  if (b.action === 'SYNC_SANDBOX') {
    const res = await syncTrackingSandbox(admin, b.shipmentId, reqIp(req));
    return ok({ ok: `Sandbox sync: ${res.eventsAdded} event(s) added — labelled SANDBOX, no real courier data.`, sandbox: true });
  }
  await addManualTrackingEvent(admin, b.shipmentId, b.status ?? '', b.location ?? undefined, b.note ?? undefined, reqIp(req));
  return ok({ ok: 'Manual tracking event added.' });
});
