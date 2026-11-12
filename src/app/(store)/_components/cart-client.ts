'use client';

import { useCart, type CartLine } from '@/stores/cart';
import { toast } from '@/components/ui/overlay';

type ServerLine = {
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  vendorName: string;
  vendorSlug: string;
  image: string | null;
  size: string;
  color: string;
  unitPricePaisa: number;
  quantity: number;
  stock: number;
  available: boolean;
  unavailableReason: string | null;
};

export function toCartLine(l: ServerLine): CartLine {
  return {
    variantId: l.variantId,
    productId: l.productId,
    slug: l.slug,
    title: l.title,
    vendorName: l.vendorName,
    vendorSlug: l.vendorSlug,
    image: l.image ?? undefined,
    size: l.size,
    color: l.color,
    unitPricePaisa: l.unitPricePaisa,
    quantity: l.quantity,
    stock: l.stock,
  };
}

/** Replace the persisted optimistic store with the authoritative server cart. */
export async function syncCartFromServer(): Promise<boolean> {
  try {
    const res = await fetch('/api/cart', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = (await res.json()) as { lines: ServerLine[] };
    useCart.setState({ lines: data.lines.map(toCartLine) });
    return true;
  } catch {
    return false;
  }
}

export async function apiErrorToast(res: Response, fallback: string) {
  try {
    const data = (await res.json()) as { error?: string };
    toast('error', data.error ?? fallback);
  } catch {
    toast('error', fallback);
  }
}
