import { PackageSearch } from 'lucide-react';
import { TrackOrderForm } from '../../_components/track-order-form';

export const metadata = { title: 'Track your order — Diesel Dolls' };

export default function TrackPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg uppercase tracking-tight text-white">
          <PackageSearch className="size-4 text-white" /> Track any order
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-white/60">
          Works for guests too — you&apos;ll need the order number from your confirmation page and the email used at
          checkout. We only show shipment status, never your full address.
        </p>
      </div>
      <TrackOrderForm />
    </div>
  );
}
