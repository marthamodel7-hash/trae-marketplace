'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CreditCard, Landmark, Package, Truck } from 'lucide-react';
import { Button, Field, Input, Select, Textarea } from '@/components/ui/primitives';
import { toast } from '@/components/ui/overlay';
import { formatUSD } from '@/lib/money';
import { useCart } from '@/stores/cart';
import { syncCartFromServer } from '@/app/(store)/_components/cart-client';

export type CheckoutAddress = {
  id: string;
  label: string | null;
  recipient: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postalCode: string | null;
  isDefault: boolean;
};

export type CheckoutLine = {
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  vendorName: string;
  image: string | null;
  size: string;
  color: string;
  unitPricePaisa: number;
  quantity: number;
  stock: number;
  available: boolean;
};

const STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];

const NEW_FORM = { recipient: '', phone: '', line1: '', line2: '', city: '', state: 'California', postalCode: '', label: '' };

function idempotencyKey(): string {
  let k = sessionStorage.getItem('trae_checkout_key');
  if (!k) {
    k = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? `chk_${crypto.randomUUID()}` : `chk_${Math.random().toString(36).slice(2)}${Date.now()}`;
    sessionStorage.setItem('trae_checkout_key', k);
  }
  return k;
}

export function CheckoutForm({
  addresses,
  lines,
  enabledMethods,
}: {
  addresses: CheckoutAddress[];
  lines: CheckoutLine[];
  enabledMethods: string[];
}) {
  const router = useRouter();
  const [addressMode, setAddressMode] = useState<'saved' | 'new'>(addresses.length > 0 ? 'saved' : 'new');
  const [addressId, setAddressId] = useState(addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? '');
  const [form, setForm] = useState(NEW_FORM);
  const [method, setMethod] = useState(enabledMethods[0] ?? 'COD');
  const [paymentReference, setPaymentReference] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [lineErrors, setLineErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const usable = lines.filter((l) => l.available);
  const unavailable = lines.filter((l) => !l.available);
  const subtotal = usable.reduce((a, l) => a + l.unitPricePaisa * l.quantity, 0);
  const vendorCount = new Set(usable.map((l) => l.vendorName)).size;

  const validate = () => {
    const e: Record<string, string> = {};
    if (addressMode === 'new') {
      if (form.recipient.trim().length < 2) e.recipient = 'Recipient name is required.';
      if (!/^(\+1)?\d{10}$/.test(form.phone.trim().replaceAll('-', '').replaceAll(' ', ''))) e.phone = 'Valid US phone number required (e.g. 415-555-0199).';
      if (form.line1.trim().length < 5) e.line1 = 'Street address is required.';
      if (form.city.trim().length < 2) e.city = 'City is required — shipping is quoted per city.';
    }
    if (addressMode === 'saved' && !addressId) e.addressId = 'Choose a delivery address.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    if (!validate() || usable.length === 0) return;
    setSubmitting(true);
    setLineErrors([]);
    try {
      const body: Record<string, unknown> = { paymentMethod: method, idempotencyKey: idempotencyKey() };
      if (addressMode === 'saved') body.addressId = addressId;
      else
        body.address = {
          recipient: form.recipient.trim(),
          phone: form.phone.trim(),
          line1: form.line1.trim(),
          line2: form.line2.trim() || undefined,
          city: form.city.trim(),
          state: form.state,
          postalCode: form.postalCode.trim() || undefined,
          label: form.label.trim() || undefined,
        };
      if (paymentReference.trim()) body.paymentReference = paymentReference.trim();
      if (note.trim()) body.note = note.trim();

      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        orderNo?: string;
        error?: string;
        code?: string;
        details?: { lineErrors?: { message: string }[] };
        sandbox?: boolean;
      };
      if (!res.ok) {
        if (data.code === 'CART_INVALID' && data.details?.lineErrors) {
          setLineErrors(data.details.lineErrors.map((x) => x.message));
          await syncCartFromServer();
          toast('error', 'Your cart was updated — check the items below.');
        } else {
          toast('error', data.error ?? 'Checkout failed. Please try again.');
        }
        return;
      }
      sessionStorage.removeItem('trae_checkout_key');
      useCart.getState().clear();
      router.push(`/checkout/${data.orderNo}?placed=1`);
    } catch {
      toast('error', 'Network error — your card was NOT charged twice; the request is idempotent.');
    } finally {
      setSubmitting(false);
    }
  };

  if (lines.length === 0) {
    return (
      <div className="rounded-card hairline bg-ink-900/50 px-6 py-16 text-center">
        <p className="font-display text-lg">Nothing to check out</p>
        <p className="mt-2 text-sm text-muted">Your cart is empty — add a piece first.</p>
        <Link href="/shop" className="mt-6 inline-block">
          <Button size="sm">Shop the drop</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
      <div className="space-y-10">
        {/* ---- Address ---- */}
        <section>
          <h2 className="mb-4 flex items-center gap-2 font-display text-lg">
            <Package className="size-4 text-signal" /> Delivery address
          </h2>
          {addresses.length > 0 && (
            <div className="mb-4 flex gap-2 text-xs">
              <button type="button" onClick={() => setAddressMode('saved')} className={addressMode === 'saved' ? 'rounded-full bg-paper px-3 py-1.5 font-medium text-ink-950' : 'rounded-full hairline px-3 py-1.5 text-muted hover:text-paper'}>
                Saved addresses
              </button>
              <button type="button" onClick={() => setAddressMode('new')} className={addressMode === 'new' ? 'rounded-full bg-paper px-3 py-1.5 font-medium text-ink-950' : 'rounded-full hairline px-3 py-1.5 text-muted hover:text-paper'}>
                New address
              </button>
            </div>
          )}
          {addressMode === 'saved' ? (
            <div className="space-y-2">
              {addresses.map((a) => (
                <label key={a.id} className={`flex cursor-pointer items-start gap-3 rounded-card p-4 hairline transition-colors ${addressId === a.id ? 'border-signal/50 bg-signal/[0.04]' : 'hover:bg-white/[0.02]'}`}>
                  <input type="radio" name="addressId" checked={addressId === a.id} onChange={() => setAddressId(a.id)} className="mt-1 accent-[#d9b45b]" />
                  <span className="text-[13px] leading-relaxed">
                    <span className="block font-medium text-paper">
                      {a.recipient}
                      {a.label && <span className="ml-2 text-xs text-faint">({a.label})</span>}
                      {a.isDefault && <span className="ml-2 text-[10px] uppercase tracking-wide text-signal">default</span>}
                    </span>
                    <span className="block text-muted">
                      {a.line1}
                      {a.line2 ? `, ${a.line2}` : ''}, {a.city} {a.state}
                      {a.postalCode ? ` ${a.postalCode}` : ''}
                    </span>
                    <span className="block text-faint">{a.phone}</span>
                  </span>
                </label>
              ))}
              {errors.addressId && <p className="text-xs text-danger">{errors.addressId}</p>}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Recipient" required error={errors.recipient}>
                <Input value={form.recipient} onChange={(e) => setForm({ ...form, recipient: e.target.value })} autoComplete="name" />
              </Field>
              <Field label="Phone" required error={errors.phone} hint="e.g. 415-555-0199">
                <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" inputMode="tel" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Street address" required error={errors.line1}>
                  <Input value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} autoComplete="address-line1" placeholder="House / flat, street, area" />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Apartment / floor (optional)">
                  <Input value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} autoComplete="address-line2" />
                </Field>
              </div>
              <Field label="City" required error={errors.city} hint="Courier rates are quoted per city">
                <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} autoComplete="address-level2" />
              </Field>
              <Field label="State" required>
                <Select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>
                  {STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Postal code (optional)">
                <Input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} autoComplete="postal-code" />
              </Field>
              <Field label="Label (optional)" hint="Home, office…">
                <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} maxLength={40} />
              </Field>
            </div>
          )}
        </section>

        {/* ---- Payment ---- */}
        <section>
          <h2 className="mb-4 flex items-center gap-2 font-display text-lg">
            <Truck className="size-4 text-signal" /> Payment
          </h2>
          <div className="space-y-2">
            {enabledMethods.includes('COD') && (
              <label className={`flex cursor-pointer items-start gap-3 rounded-card p-4 hairline ${method === 'COD' ? 'border-signal/50 bg-signal/[0.04]' : 'hover:bg-white/[0.02]'}`}>
                <input type="radio" name="method" checked={method === 'COD'} onChange={() => setMethod('COD')} className="mt-1 accent-[#d9b45b]" />
                <span>
                  <span className="block text-sm font-medium text-paper">Cash on delivery</span>
                  <span className="block text-xs text-muted">Pay the courier when your parcel arrives. Order is confirmed immediately.</span>
                </span>
              </label>
            )}
            {enabledMethods.includes('BANK_TRANSFER') && (
              <label className={`flex cursor-pointer items-start gap-3 rounded-card p-4 hairline ${method === 'BANK_TRANSFER' ? 'border-signal/50 bg-signal/[0.04]' : 'hover:bg-white/[0.02]'}`}>
                <input type="radio" name="method" checked={method === 'BANK_TRANSFER'} onChange={() => setMethod('BANK_TRANSFER')} className="mt-1 accent-[#d9b45b]" />
                <span className="flex-1">
                  <span className="flex items-center gap-2 text-sm font-medium text-paper">
                    <Landmark className="size-4 text-muted" /> Bank transfer / IBFT
                  </span>
                  <span className="block text-xs text-muted">We hold the order until the payment is verified by our team.</span>
                  {method === 'BANK_TRANSFER' && (
                    <span className="mt-3 block">
                      <Input value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Your transfer reference (optional)" maxLength={120} />
                    </span>
                  )}
                </span>
              </label>
            )}
            {enabledMethods.includes('CARD') && (
              <label className={`flex cursor-pointer items-start gap-3 rounded-card p-4 hairline ${method === 'CARD' ? 'border-signal/50 bg-signal/[0.04]' : 'hover:bg-white/[0.02]'}`}>
                <input type="radio" name="method" checked={method === 'CARD'} onChange={() => setMethod('CARD')} className="mt-1 accent-[#d9b45b]" />
                <span>
                  <span className="flex items-center gap-2 text-sm font-medium text-paper">
                    <CreditCard className="size-4 text-muted" /> Card
                    <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-warning">sandbox</span>
                  </span>
                  <span className="block text-xs text-muted">No real gateway is onboarded yet — card payments run against a labelled sandbox. No money moves.</span>
                </span>
              </label>
            )}
          </div>
          <div className="mt-4">
            <Field label="Order note for the vendors (optional)">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Gift wrap, delivery instructions…" className="min-h-20" />
            </Field>
          </div>
        </section>
      </div>

      {/* ---- Summary ---- */}
      <aside className="h-fit rounded-card hairline bg-ink-900/60 p-6 lg:sticky lg:top-24">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-faint">Order summary</p>
        <div className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
          {usable.map((l) => (
            <div key={l.variantId} className="flex items-center gap-3">
              {l.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.image} alt="" className="size-12 rounded object-cover hairline" />
              ) : (
                <div className="size-12 rounded bg-ink-800 hairline" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-paper">{l.title}</p>
                <p className="text-[11px] text-faint">
                  {l.color} / {l.size} × {l.quantity}
                </p>
              </div>
              <p className="text-xs tabular-nums text-muted">{formatUSD(l.unitPricePaisa * l.quantity)}</p>
            </div>
          ))}
        </div>
        {unavailable.length > 0 && (
          <div className="mt-4 rounded-lg bg-danger/10 p-3 text-xs leading-relaxed text-danger">
            {unavailable.length} item{unavailable.length > 1 ? 's are' : ' is'} no longer available and {unavailable.length > 1 ? 'were' : 'was'} excluded.{' '}
            <Link href="/cart" className="underline">
              Review cart
            </Link>
          </div>
        )}
        <div className="mt-5 space-y-1.5 border-t border-hairline pt-4 text-sm">
          <div className="flex justify-between text-muted">
            <span>Items subtotal</span>
            <span className="tabular-nums text-paper">{formatUSD(subtotal)}</span>
          </div>
          <div className="flex justify-between text-xs text-faint">
            <span>
              Shipping ({vendorCount} {vendorCount === 1 ? 'shipment' : 'shipments'})
            </span>
            <span>quoted by city at finalisation</span>
          </div>
        </div>
        <Button size="lg" className="mt-6 w-full" onClick={() => void submit()} loading={submitting} disabled={usable.length === 0}>
          Place order
        </Button>
        <p className="mt-3 text-center text-[11px] leading-relaxed text-faint">
          Server-side pricing &amp; stock apply. Submitting twice won’t duplicate — the request is idempotent.
        </p>
        {lineErrors.length > 0 && (
          <ul className="mt-4 space-y-1 rounded-lg bg-danger/10 p-3 text-xs text-danger">
            {lineErrors.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
