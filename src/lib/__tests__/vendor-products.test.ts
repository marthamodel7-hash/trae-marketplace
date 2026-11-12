import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_STATUS, VERSION_STATUS } from '../enums';
import {
  productInputSchema,
  submitProductChanges,
  withdrawProductVersion,
  type ProductInput,
} from '../services/vendor';
import { makeProduct, makeVendor, prisma, wipe } from './fixtures';

// The shared Vitest config has no @ alias. Bridge vendor.ts imports to REAL modules
// locally: no Prisma, service, audit or notification implementation is stubbed.
vi.mock('@/lib/db', () => import('../db'));
vi.mock('@/lib/api', () => import('../api'));
vi.mock('@/lib/audit', () => import('../audit'));
vi.mock('@/lib/notify', () => import('../notify'));
vi.mock('@/lib/settings', () => import('../settings'));
vi.mock('@/lib/crypto', () => import('../crypto'));
vi.mock('@/lib/auth', () => import('../auth'));
vi.mock('@/lib/rbac', () => import('../rbac'));
vi.mock('@/lib/enums', () => import('../enums'));
vi.mock('@/lib/ids', () => import('../ids'));
vi.mock('@/lib/validation', () => import('../validation'));
vi.mock('@/lib/courier', () => import('../courier'));

const SEEDED_IMAGE = '/products/mazar-light-oversized-tee-black-neon.svg';
const UPLOADED_IMAGE = '/uploads/0123456789abcdef.webp';
// A price increase from Rs. 500 to Rs. 650 must await approval on live products.
const LIVE_PRICE_PAISA = 50_000;
const CHANGED_PRICE_PAISA = 65_000;
const STOCK_INCREASE = 5;

function readProduct(productId: string) {
  return prisma.product.findUniqueOrThrow({
    where: { id: productId },
    include: {
      images: { orderBy: { sortOrder: 'asc' } },
      variants: { orderBy: { id: 'asc' } },
    },
  });
}

async function productFixture(status: string = PRODUCT_STATUS.PUBLISHED) {
  const vendor = await makeVendor();
  const fixture = await makeProduct(vendor.profile.id, LIVE_PRICE_PAISA);
  await prisma.product.update({
    where: { id: fixture.product.id },
    data: {
      status,
      images: { create: { url: SEEDED_IMAGE, alt: fixture.product.title, sortOrder: 0 } },
    },
  });
  return { ...vendor, ...fixture, before: await readProduct(fixture.product.id) };
}

function validInput(
  fixture: Awaited<ReturnType<typeof makeProduct>>,
  imageUrls: string[] = [SEEDED_IMAGE],
): ProductInput {
  return productInputSchema.parse({
    title: 'Mazar Light Oversized Cotton Tee',
    description: 'A breathable oversized cotton tee with a durable screen-printed graphic.',
    fabric: 'Heavyweight cotton jersey',
    categoryId: fixture.category.id,
    pricePaisa: CHANGED_PRICE_PAISA,
    sizes: ['M'],
    colors: ['Black'],
    imageUrls,
    variants: [{
      size: 'M',
      color: 'Black',
      stock: fixture.variant.stock + STOCK_INCREASE,
      priceDeltaPaisa: fixture.variant.priceDeltaPaisa,
    }],
  });
}

describe('vendor product image regression (isolated database)', () => {
  beforeEach(wipe);
  afterAll(wipe);

  it('accepts a retained seeded SVG and queues changed price/images without touching the live listing', async () => {
    // Objective: Seeded catalog art must not block edits or bypass published-product approval.
    // Arrange
    const fixture = await productFixture();
    const input = validInput(fixture, [SEEDED_IMAGE, UPLOADED_IMAGE]);

    // Act
    const result = await submitProductChanges(fixture.user, fixture.profile, fixture.product.id, input);

    // Assert
    expect(result).toEqual({ kind: 'VERSION', versionId: expect.any(String) });
    const versions = await prisma.productVersion.findMany({ where: { productId: fixture.product.id } });
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({
      id: result.versionId,
      productId: fixture.product.id,
      status: VERSION_STATUS.PENDING,
      changeType: 'EDIT',
    });
    expect(JSON.parse(versions[0].data)).toMatchObject({
      ...input,
      stockDeltas: { [fixture.variant.id]: STOCK_INCREASE },
    });
    // Compare persisted image rows and variants too, not just the base price.
    expect(await readProduct(fixture.product.id)).toEqual(fixture.before);
  });

  it.each([
    SEEDED_IMAGE,
    '/products/cotton-tee-2.jpg',
    '/products/cotton-tee-2.jpeg',
    '/products/cotton-tee-2.png',
    '/products/cotton-tee-2.webp',
    '/uploads/0123456789abcdef.jpg',
    '/uploads/0123456789abcdef.jpeg',
    '/uploads/0123456789abcdef.png',
    UPLOADED_IMAGE,
  ])('updates a draft directly with the safe image %s', async (imageUrl) => {
    // Objective: Both allowed image sources/formats remain valid for pre-approval direct edits.
    // Arrange
    const fixture = await productFixture(PRODUCT_STATUS.DRAFT);
    const input = validInput(fixture, [imageUrl]);

    // Act
    const result = await submitProductChanges(fixture.user, fixture.profile, fixture.product.id, input);

    // Assert
    expect(result).toEqual({ kind: 'DIRECT' });
    const updated = await readProduct(fixture.product.id);
    expect(updated).toMatchObject({
      status: PRODUCT_STATUS.DRAFT,
      title: input.title,
      description: input.description,
      fabric: input.fabric,
      categoryId: input.categoryId,
      basePricePaisa: CHANGED_PRICE_PAISA,
      sizesCsv: 'M',
      colorsCsv: 'Black',
    });
    expect(updated.images.map(({ url, alt, sortOrder }) => ({ url, alt, sortOrder }))).toEqual([
      { url: imageUrl, alt: input.title, sortOrder: 0 },
    ]);
    expect(updated.variants).toHaveLength(1);
    expect(updated.variants[0]).toMatchObject({
      id: fixture.variant.id,
      ...input.variants![0],
      active: true,
    });
    expect(await prisma.productVersion.count({ where: { productId: fixture.product.id } })).toBe(0);
  });

  it('returns a corrected draft to the pending review queue', async () => {
    const fixture = await productFixture(PRODUCT_STATUS.DRAFT);
    await prisma.product.update({
      where: { id: fixture.product.id },
      data: { rejectionReason: 'Please clarify the fabric composition.' },
    });
    await submitProductChanges(fixture.user, fixture.profile, fixture.product.id, validInput(fixture));
    expect(await readProduct(fixture.product.id)).toMatchObject({
      status: PRODUCT_STATUS.PENDING,
      rejectionReason: null,
    });
  });

  describe.each([PRODUCT_STATUS.PUBLISHED, PRODUCT_STATUS.DRAFT])('%s image validation', (status) => {
    it.each([
      '/products/../private.svg',
      '/products/%2e%2e/private.svg',
      '/products/..\\private.svg',
      'https://example.com/image.png',
      '//example.com/image.png',
      '/products/cotton-tee.svg?cache=1',
      '/products/cotton-tee.gif',
      '/uploads/0123456789abcdef.svg',
      '/uploads/not-a-hex.png',
    ])('rejects %s with BAD_IMAGE and leaves the database unchanged', async (imageUrl) => {
      // Objective: Accepting seeded assets must not admit traversal, external URLs or non-allowlisted files.
      // Arrange: Put the unsafe URL after a valid image to ensure every reference is checked.
      const fixture = await productFixture(status);
      const input = validInput(fixture, [SEEDED_IMAGE, imageUrl]);

      // Act & Assert
      await expect(
        submitProductChanges(fixture.user, fixture.profile, fixture.product.id, input),
      ).rejects.toMatchObject({ status: 422, code: 'BAD_IMAGE' });
      expect(await readProduct(fixture.product.id)).toEqual(fixture.before);
      expect(await prisma.productVersion.count({ where: { productId: fixture.product.id } })).toBe(0);
    });
  });

  it.each([PRODUCT_STATUS.PUBLISHED, PRODUCT_STATUS.DRAFT])(
    'returns NOT_FOUND for another vendor editing a %s product',
    async (status) => {
      // Objective: Neither the version nor direct-edit path may change another vendor's product.
      // Arrange
      const owner = await productFixture(status);
      const other = await makeVendor();
      const input = validInput(owner);

      // Act & Assert
      await expect(
        submitProductChanges(other.user, other.profile, owner.product.id, input),
      ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
      expect(await readProduct(owner.product.id)).toEqual(owner.before);
      expect(await prisma.productVersion.count({ where: { productId: owner.product.id } })).toBe(0);
    },
  );

  it('withdraws a pending seeded-image version without applying its changes', async () => {
    // Objective: The owner can cancel proposed edits while the live listing stays unchanged.
    // Arrange
    const fixture = await productFixture();
    const submitted = await submitProductChanges(
      fixture.user, fixture.profile, fixture.product.id, validInput(fixture),
    );
    const pending = await prisma.productVersion.findFirstOrThrow({
      where: { productId: fixture.product.id, status: VERSION_STATUS.PENDING },
    });

    // Act
    const result = await withdrawProductVersion(fixture.user, fixture.profile, fixture.product.id);

    // Assert
    expect(submitted).toEqual({ kind: 'VERSION', versionId: pending.id });
    expect(result).toEqual({ versionId: pending.id });
    expect(await prisma.productVersion.findMany({ where: { productId: fixture.product.id } })).toEqual([
      expect.objectContaining({ id: pending.id, status: VERSION_STATUS.SUPERSEDED, data: pending.data }),
    ]);
    expect(await readProduct(fixture.product.id)).toEqual(fixture.before);
  });

  it('rejects withdrawal when there is no pending version', async () => {
    // Objective: Withdrawing nonexistent changes must fail explicitly without changing the product.
    // Arrange
    const fixture = await productFixture();

    // Act & Assert
    await expect(
      withdrawProductVersion(fixture.user, fixture.profile, fixture.product.id),
    ).rejects.toMatchObject({ status: 409, code: 'NO_PENDING' });
    expect(await readProduct(fixture.product.id)).toEqual(fixture.before);
    expect(await prisma.productVersion.count({ where: { productId: fixture.product.id } })).toBe(0);
  });

  it('returns NOT_FOUND when another vendor tries to withdraw a pending version', async () => {
    // Objective: Ownership checks must protect pending changes from cross-vendor withdrawal.
    // Arrange
    const owner = await productFixture();
    const other = await makeVendor();
    await submitProductChanges(owner.user, owner.profile, owner.product.id, validInput(owner));
    const pending = await prisma.productVersion.findFirstOrThrow({
      where: { productId: owner.product.id, status: VERSION_STATUS.PENDING },
    });

    // Act & Assert
    await expect(
      withdrawProductVersion(other.user, other.profile, owner.product.id),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    expect(await prisma.productVersion.findMany({ where: { productId: owner.product.id } })).toEqual([pending]);
    expect(await readProduct(owner.product.id)).toEqual(owner.before);
  });
});
