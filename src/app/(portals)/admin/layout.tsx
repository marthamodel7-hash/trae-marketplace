import type { ReactNode } from 'react';
import { requireAdminPage } from '@/lib/rbac';
import { PortalShell, type NavSection } from '@/components/layout/portal-shell';
import { pendingCounts } from './_lib/queries';
import { Banknote, ClipboardCheck, CreditCard, Landmark, LayoutDashboard, MessageSquare, Package, Percent, RotateCcw, ScrollText, Settings, ShoppingCart, Store, Tags, Truck, Users, Wallet } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireAdminPage();
  const c = await pendingCounts();

  const sections: NavSection[] = [
    {
      heading: 'Overview',
      items: [{ href: '/admin/dashboard', label: 'Dashboard', icon: <LayoutDashboard /> }],
    },
    {
      heading: 'Moderation',
      items: [
        { href: '/admin/vendors/applications', label: 'Vendor Applications', icon: <Store />, badge: c.applications },
        { href: '/admin/vendors', label: 'Vendors', icon: <Users /> },
        { href: '/admin/products/review', label: 'Product Review', icon: <ClipboardCheck />, badge: c.productReviews },
        { href: '/admin/products', label: 'Products', icon: <Package /> },
      ],
    },
    {
      heading: 'Operations',
      items: [
        { href: '/admin/orders', label: 'Orders', icon: <ShoppingCart /> },
        { href: '/admin/customers', label: 'Customers', icon: <Users /> },
        { href: '/admin/support', label: 'Support', icon: <MessageSquare /> },
        { href: '/admin/payments', label: 'Payments', icon: <CreditCard />, badge: c.paymentsAwaiting },
        { href: '/admin/returns', label: 'Returns', icon: <RotateCcw />, badge: c.returns },
        { href: '/admin/refunds', label: 'Refunds', icon: <Landmark /> },
      ],
    },
    {
      heading: 'Finance',
      items: [
        { href: '/admin/finance', label: 'Finance / Ledger', icon: <Landmark /> },
        { href: '/admin/commissions', label: 'Commissions', icon: <Percent /> },
        { href: '/admin/payouts', label: 'Payouts', icon: <Banknote />, badge: c.payouts },
        { href: '/admin/cod-reconciliation', label: 'COD Reconciliation', icon: <Wallet /> },
      ],
    },
    {
      heading: 'Logistics',
      items: [
        { href: '/admin/shipping', label: 'Shipping', icon: <Truck /> },
        { href: '/admin/couriers', label: 'Couriers', icon: <Truck /> },
      ],
    },
    {
      heading: 'Platform',
      items: [
        { href: '/admin/categories', label: 'Categories', icon: <Tags /> },
        { href: '/admin/settings', label: 'Settings', icon: <Settings /> },
        { href: '/admin/audit-logs', label: 'Audit Logs', icon: <ScrollText /> },
      ],
    },
  ];

  return (
    <PortalShell
      sections={sections}
      brand={{ label: 'TRAЕ', sub: 'ADMIN', href: '/admin/dashboard' }}
      accent="info"
      user={{ name: user.name, email: user.email }}
    >
      {children}
    </PortalShell>
  );
}
