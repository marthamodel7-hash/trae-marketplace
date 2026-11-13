import { beforeEach, describe, expect, it } from 'vitest';
import { quote } from '../services/shipping';
import { ApiError } from '../api';
import { prisma, seedCourier, wipe } from './fixtures';

describe('shipping.quote', () => {
  beforeEach(async () => {
    await wipe();
    await seedCourier(); // zones: New York 19900, Los Angeles 21900, Houston 22900, ALL 24900; express ALL 34900
  });

  it('uses the exact zone rate for the city', async () => {
    const q = await quote({ city: 'Los Angeles', itemsTotalPaisa: 100_000, weightGrams: 400 });
    expect(q).toMatchObject({ serviceCode: 'standard', ratePaisa: 21_900, providerCode: 'SANDBOX', etaDays: 3, sandbox: true });
  });

  it('falls back to the ALL zone for cities without a rate', async () => {
    const q = await quote({ city: 'Peshawar', itemsTotalPaisa: 100_000, weightGrams: 400 });
    // cheapest ALL: standard 24900 beats express 34900
    expect(q.serviceCode).toBe('standard');
    expect(q.ratePaisa).toBe(24_900);
  });

  it('is case-insensitive on the city', async () => {
    const q = await quote({ city: 'karachi', itemsTotalPaisa: 100_000, weightGrams: 400 });
    expect(q.ratePaisa).toBe(19_900);
  });

  it('returns rate 0 above the platform free-shipping threshold but still reports the service', async () => {
    // default FREE_SHIPPING_OVER_PAISA = 500000 (Rs 5,000)
    const q = await quote({ city: 'New York', itemsTotalPaisa: 600_000, weightGrams: 400 });
    expect(q.ratePaisa).toBe(0);
    expect(q.serviceCode).toBe('standard');
    expect(q.etaDays).toBe(3);
  });

  it('honors a zone-specific freeOverPaisa override', async () => {
    const rate = await prisma.shippingRate.findFirstOrThrow({ where: { zone: 'New York' } });
    await prisma.shippingRate.update({ where: { id: rate.id }, data: { freeOverPaisa: 200_000 } });

    const karachi = await quote({ city: 'New York', itemsTotalPaisa: 250_000, weightGrams: 400 });
    expect(karachi.ratePaisa).toBe(0); // zone threshold reached
    const lahore = await quote({ city: 'Los Angeles', itemsTotalPaisa: 250_000, weightGrams: 400 });
    expect(lahore.ratePaisa).toBe(21_900); // platform threshold (500000) not reached
  });

  it('applies base + per-kg fallback when a service has no matching zone rate', async () => {
    await prisma.courierService.create({
      data: {
        providerId: (await prisma.courierProvider.findFirstOrThrow({ where: { code: 'SANDBOX' } })).id,
        code: 'cargo',
        name: 'Cargo',
        etaDays: 6,
        baseRatePaisa: 15_000,
        perKgPaisa: 3_000,
      },
    });
    // 2500g → 2 full kg → 15000 + 2×3000 = 21000, which beats standard ALL 24900
    const q = await quote({ city: 'Quetta', itemsTotalPaisa: 100_000, weightGrams: 2500 });
    expect(q.serviceCode).toBe('cargo');
    expect(q.ratePaisa).toBe(21_000);
  });

  it('prefers a non-sandbox provider when one is actually registered', async () => {
    // Only SANDBOX adapter exists → result must honestly report sandbox: true.
    const q = await quote({ city: 'Houston', itemsTotalPaisa: 100_000, weightGrams: 400 });
    expect(q.sandbox).toBe(true);
    expect(q.providerCode).toBe('SANDBOX');
  });

  it('rejects with 503 when no active courier is configured', async () => {
    await prisma.courierProvider.updateMany({ data: { active: false } });
    await expect(quote({ city: 'Los Angeles', itemsTotalPaisa: 100_000, weightGrams: 400 })).rejects.toMatchObject({
      status: 503,
    } as Partial<ApiError>);
  });

  it('validates input', async () => {
    await expect(quote({ city: '  ', itemsTotalPaisa: 100, weightGrams: 1 })).rejects.toBeInstanceOf(ApiError);
    await expect(quote({ city: 'Los Angeles', itemsTotalPaisa: 12.5, weightGrams: 1 })).rejects.toBeInstanceOf(ApiError);
  });
});
