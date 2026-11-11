import { z } from 'zod';
import { api, ok, parseBody, rateLimit, reqIp } from '@/lib/api';
import { requireAdmin } from '@/lib/rbac';
import { saveAdminSettings } from '@/lib/services/admin';

/** Free-form JSON object of {settingKey: value}; validated against SETTINGS_KEYS + type rules server-side. */
const schema = z.record(z.string(), z.unknown());

export const POST = api(async (req: Request) => {
  const admin = await requireAdmin();
  rateLimit(`admin-settings:${admin.id}`);
  const body = await parseBody(req, schema);
  await saveAdminSettings(admin, body as Record<string, unknown>, reqIp(req));
  return ok({ ok: 'Settings saved.' });
});
