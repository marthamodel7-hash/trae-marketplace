import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_STATUS, VENDOR_STATUS } from '../enums';
import { PRODUCT_PAGE_SIZE, queryShopPage } from '../services/catalog';
import { featuredProductsSettingKey, getFeaturedProductIds } from '../services/vendor';
import { makeProduct, makeVendor, prisma, setSettingRaw, wipe } from './fixtures';

// Bridge aliases to real modules, as in vendor-products.test.ts; no database or service stubs.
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

async function makeCatalogProducts(vendorId: string, count: number) {
  return Promise.all(Array.from({ length: count }, async (_, index) => {
    const fixture = await makeProduct(vendorId, (index + 1) * 10_000);
    const timestamp = new Date(Date.UTC(2026, 0, index + 1));
    const product = await prisma.product.update({
      where: { id: fixture.product.id },
      data: { publishedAt: timestamp, createdAt: timestamp },
    });
    return { ...fixture, product };
  }));
}

function productIds(result: Awaited<ReturnType<typeof queryShopPage>>) {
  return result.products.map(({ id }) => id);
}

async function saveFeatured(vendorId: string, ids: unknown) {
  await setSettingRaw(featuredProductsSettingKey(vendorId), ids);
  return getFeaturedProductIds(vendorId);
}

describe('store featured catalog (isolated database)', () => {
  beforeEach(wipe);
  afterAll(wipe);

  it('places saved featured products in configured order before the remaining newest products', async () => {
    const { profile } = await makeVendor();
    const items = await makeCatalogProducts(profile.id, 6);
    const ids = items.map(({ product }) => product.id);
    const featuredIds = await saveFeatured(profile.id, [ids[1], ids[0]]);

    const result = await queryShopPage({ vendorId: profile.id, featuredIds }, 'new', 1);

    expect(productIds(result)).toEqual([ids[1], ids[0], ids[5], ids[4], ids[3], ids[2]]);
    expect(result).toMatchObject({ total: 6, page: 1, pageSize: PRODUCT_PAGE_SIZE, totalPages: 1 });
  });

  it('deduplicates saved ids and pins at most four without dropping extra selections from the catalog', async () => {
    const { profile } = await makeVendor();
    const items = await makeCatalogProducts(profile.id, 7);
    const ids = items.map(({ product }) => product.id);
    const featuredIds = await saveFeatured(profile.id, [ids[0], ids[0], ids[2], ids[1], ids[3], ids[4], ids[5]]);

    const result = await queryShopPage({ vendorId: profile.id, featuredIds }, 'new', 1);

    expect(productIds(result)).toEqual([ids[0], ids[2], ids[1], ids[3], ids[6], ids[5], ids[4]]);
    expect(result.total).toBe(ids.length);
  });

  it.each([
    { label: 'category', category: true, size: false, expected: [2, 3, 0, 4] },
    { label: 'size', category: false, size: true, expected: [1, 0, 4] },
    { label: 'category and size', category: true, size: true, expected: [0, 4] },
  ])('applies $label filters to both featured and ordinary products', async ({ category, size, expected }) => {
    const { profile } = await makeVendor();
    const items = await makeCatalogProducts(profile.id, 6);
    const ids = items.map(({ product }) => product.id);
    const categoryId = items[0].category.id;
    await prisma.product.updateMany({
      where: { id: { in: [ids[2], ids[3], ids[4]] } },
      data: { categoryId },
    });
    await prisma.productVariant.updateMany({
      where: { productId: { in: [ids[2], ids[5]] } },
      data: { size: 'L' },
    });
    await prisma.productVariant.update({ where: { id: items[3].variant.id }, data: { active: false } });
    const featuredIds = await saveFeatured(profile.id, [ids[1], ids[2], ids[3], ids[0]]);

    const result = await queryShopPage({
      vendorId: profile.id,
      featuredIds,
      categoryIds: category ? [categoryId] : undefined,
      size: size ? 'M' : undefined,
    }, 'new', 1);

    expect(productIds(result)).toEqual(expected.map((index) => ids[index]));
    expect(result.total).toBe(expected.length);
  });

  it.each([
    PRODUCT_STATUS.DRAFT,
    PRODUCT_STATUS.PENDING,
    PRODUCT_STATUS.REJECTED,
    PRODUCT_STATUS.ARCHIVED,
  ])('ignores foreign, %s, deleted and missing featured ids', async (status) => {
    const { profile } = await makeVendor();
    const items = await makeCatalogProducts(profile.id, 4);
    const other = await makeVendor();
    const foreign = await makeProduct(other.profile.id);
    await prisma.product.update({ where: { id: items[2].product.id }, data: { status } });
    await prisma.product.update({ where: { id: items[3].product.id }, data: { deletedAt: new Date() } });
    const featuredIds = await saveFeatured(profile.id, [
      foreign.product.id, items[2].product.id, items[3].product.id, 'missing-product',
    ]);

    const result = await queryShopPage({ vendorId: profile.id, featuredIds }, 'new', 1);

    expect(productIds(result)).toEqual([items[1].product.id, items[0].product.id]);
    expect(result.total).toBe(2);
  });

  it('does not expose products from an unapproved vendor even when featured', async () => {
    const { profile } = await makeVendor({ status: VENDOR_STATUS.PENDING });
    const { product } = await makeProduct(profile.id);
    const featuredIds = await saveFeatured(profile.id, [product.id]);

    const result = await queryShopPage({ vendorId: profile.id, featuredIds }, 'new', 1);

    expect(result).toMatchObject({ products: [], total: 0, totalPages: 1 });
  });

  it.each([0, 1, 4])('paginates with %i matching pins without repeats or omitted ordinary products', async (matchingPins) => {
    const { profile } = await makeVendor();
    const items = await makeCatalogProducts(profile.id, PRODUCT_PAGE_SIZE + 6);
    const ids = items.map(({ product }) => product.id);
    const matchingIds = ids.filter((_, index) => index >= 4 || index < matchingPins);
    const categoryId = items[items.length - 1].category.id;
    await prisma.product.updateMany({ where: { id: { in: matchingIds } }, data: { categoryId } });
    const featuredIds = await saveFeatured(profile.id, [ids[3], ids[2], ids[1], ids[0]]);
    const pins = featuredIds.filter((id) => matchingIds.includes(id));
    const expected = [...pins, ...[...matchingIds].reverse().filter((id) => !pins.includes(id))];
    const filter = { vendorId: profile.id, categoryIds: [categoryId], featuredIds };

    const [first, second, pastEnd] = await Promise.all([
      queryShopPage(filter, 'new', 1),
      queryShopPage(filter, 'new', 2),
      queryShopPage(filter, 'new', 3),
    ]);

    expect(productIds(first)).toEqual(expected.slice(0, PRODUCT_PAGE_SIZE));
    expect(productIds(second)).toEqual(expected.slice(PRODUCT_PAGE_SIZE));
    expect(productIds(pastEnd)).toEqual([]);
    expect(first).toMatchObject({ total: expected.length, page: 1, pageSize: PRODUCT_PAGE_SIZE, totalPages: 2 });
    expect(second).toMatchObject({ total: expected.length, page: 2, totalPages: 2 });
    expect(pastEnd).toMatchObject({ total: expected.length, page: 3, totalPages: 2 });
    const combined = [...productIds(first), ...productIds(second)];
    expect(combined).toEqual(expected);
    expect(new Set(combined).size).toBe(expected.length);
  });

  it.each(['price_asc', 'price_desc', 'popular'] as const)('leaves %s ordering unchanged', async (sort) => {
    const { profile } = await makeVendor();
    const items = await makeCatalogProducts(profile.id, 4);
    const featuredIds = await saveFeatured(profile.id, [items[2].product.id, items[0].product.id]);
    const baseline = await queryShopPage({ vendorId: profile.id }, sort, 1);

    const result = await queryShopPage({ vendorId: profile.id, featuredIds }, sort, 1);

    expect(result).toEqual(baseline);
  });

  it('keeps default callers and another store independent of saved selections', async () => {
    const owner = await makeVendor();
    const other = await makeVendor();
    const ownItems = await makeCatalogProducts(owner.profile.id, 3);
    const otherItems = await makeCatalogProducts(other.profile.id, 3);
    await saveFeatured(owner.profile.id, [ownItems[0].product.id]);
    const ownNewest = ownItems.map(({ product }) => product.id).reverse();
    const otherNewest = otherItems.map(({ product }) => product.id).reverse();

    const normal = await queryShopPage({ vendorId: owner.profile.id }, 'new', 1);
    const empty = await queryShopPage({ vendorId: owner.profile.id, featuredIds: [] }, 'new', 1);
    const otherResult = await queryShopPage({
      vendorId: other.profile.id, featuredIds: await getFeaturedProductIds(other.profile.id),
    }, 'new', 1);

    expect(productIds(normal)).toEqual(ownNewest);
    expect(empty).toEqual(normal);
    expect(productIds(otherResult)).toEqual(otherNewest);
    const otherFeatured = await saveFeatured(other.profile.id, [otherItems[0].product.id]);
    const configuredOther = await queryShopPage({ vendorId: other.profile.id, featuredIds: otherFeatured }, 'new', 1);
    expect(productIds(configuredOther)).toEqual([otherItems[0].product.id, otherItems[2].product.id, otherItems[1].product.id]);
  });

  it('ignores non-string values in a saved array before querying featured products', async () => {
    const { profile } = await makeVendor();
    const items = await makeCatalogProducts(profile.id, 3);
    const featuredIds = await saveFeatured(profile.id, [null, 42, {}, items[0].product.id]);

    const result = await queryShopPage({ vendorId: profile.id, featuredIds }, 'new', 1);

    expect(productIds(result)).toEqual([items[0].product.id, items[2].product.id, items[1].product.id]);
    expect(result.total).toBe(3);
  });
});
