import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { allSettings } from '@/lib/settings';
import { PageHeader } from '@/components/layout/portal-shell';
import { SettingsForm } from '../_components/settings-form';

export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  await requireAdminPage();

  const [settings, services] = await Promise.all([
    allSettings(),
    prisma.courierService.findMany({ select: { code: true }, distinct: ['code'], orderBy: { code: 'asc' } }),
  ]);

  const serviceCodes = services.map((s) => s.code);

  return (
    <div>
      <PageHeader
        title="Platform settings"
        body="Operational defaults for commission, payments, returns, shipping, and vendor onboarding. Every change is validated server-side and written to the audit log. Each section saves independently."
      />
      <SettingsForm initial={settings as Record<string, string | number | boolean | string[]>} serviceCodes={serviceCodes} />
    </div>
  );
}
