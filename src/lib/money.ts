// All monetary values are integer paisa (1 PKR = 100 paisa). Never floats.

export const PAISA_PER_RUPEE = 100;

export function toPaisa(paise: number): number {
  if (!Number.isInteger(paise)) throw new Error('monetary values must be integer paisa');
  return paise;
}

export function rupeesToPaisa(rupees: number): number {
  return Math.round(rupees * PAISA_PER_RUPEE);
}

export function paisaToRupees(paisa: number): number {
  return paisa / PAISA_PER_RUPEE;
}

/** "Rs. 2,450" or "Rs. 2,450.50" */
export function formatPKR(paisa: number): string {
  const rupees = paisa / PAISA_PER_RUPEE;
  const hasFraction = paisa % PAISA_PER_RUPEE !== 0;
  return `Rs. ${rupees.toLocaleString('en-PK', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;
}

/** basis points: 1050 = 10.50% — commission on a paisa amount, rounded down */
export function applyBps(amountPaisa: number, bps: number): number {
  return Math.floor((amountPaisa * bps) / 10000);
}

export function discountPercent(paisa: number, compareAtPaisa?: number | null): number | null {
  if (!compareAtPaisa || compareAtPaisa <= paisa) return null;
  return Math.round(((compareAtPaisa - paisa) / compareAtPaisa) * 100);
}
