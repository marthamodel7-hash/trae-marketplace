/**
 * One-off importer — Diesel Dolls hoodie catalogue from the desktop photo set.
 *
 * Images live in public/products (app-served, so they work everywhere without Blob).
 * Products are published directly under a dedicated house vendor store so the
 * storefront and /store/diesel-dolls show them immediately.
 *
 * Idempotent: safe to re-run — every slug is deleted and recreated.
 *
 * Usage:
 *   npx tsx prisma/import-diesel-dolls.ts                     # .env (local)
 *   $env:DATABASE_URL="<prod-url>"; npx tsx prisma/import-diesel-dolls.ts
 */
import { config as loadEnv } from 'dotenv';
loadEnv();

import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const CATEGORY_SLUG = 'hoodies';
const STORE = {
  email: 'house@diesel-dolls.com',
  storeName: 'Diesel Dolls',
  slug: 'diesel-dolls',
  legalName: 'Diesel Dolls',
};

const PRICE_USD = 5999; // $59.99 (money is integer cents)

const PRODUCTS = [
  { slug: 'dd-hoodie-freedom-rig', title: 'Freedom Rig Hoodie', image: '/products/dd-hoodie-freedom-rig.jpg' },
  { slug: 'dd-hoodie-campfire', title: 'Campfire Diesel Dolls Hoodie', image: '/products/dd-hoodie-campfire.jpg' },
  { slug: 'dd-hoodie-flag-runner', title: 'Flag Runner Hoodie', image: '/products/dd-hoodie-flag-runner.jpg' },
  { slug: 'dd-hoodie-distressed-flag', title: 'Distressed Flag Hoodie', image: '/products/dd-hoodie-distressed-flag.jpg' },
  { slug: 'dd-hoodie-thunder-rig', title: 'Thunder Rig Hoodie', image: '/products/dd-hoodie-thunder-rig.jpg' },
  { slug: 'dd-hoodie-horns', title: 'Longhorn Flag Hoodie', image: '/products/dd-hoodie-horns.jpg' },
  { slug: 'dd-hoodie-pink-wings', title: 'Pink Wings Hoodie', image: '/products/dd-hoodie-pink-wings.jpg' },
  { slug: 'dd-hoodie-pink-rig', title: 'Pink Rig Hoodie', image: '/products/dd-hoodie-pink-rig.jpg' },
  { slug: 'dd-hoodie-chrome-flame', title: 'Chrome Flame Hoodie', image: '/products/dd-hoodie-chrome-flame.jpg' },
  { slug: 'dd-hoodie-original', title: 'Original Rig Hoodie', image: '/products/dd-hoodie-original.jpg' },
];

const SIZES = ['S', 'M', 'L', 'XL', '2XL'];

async function main() {
  const category = await prisma.category.findFirst({ where: { slug: CATEGORY_SLUG } });
  if (!category) throw new Error(`Category "${CATEGORY_SLUG}" not found — create it first.`);

  // House vendor store (one user owns it; the password is never used to sign in).
  let user = await prisma.user.findUnique({ where: { email: STORE.email } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        email: STORE.email,
        name: STORE.storeName,
        role: 'VENDOR',
        status: 'ACTIVE',
        passwordHash: crypto.randomBytes(32).toString('hex'),
      },
    });
  }
  const vendor =
    (await prisma.vendorProfile.findUnique({ where: { userId: user.id } })) ??
    (await prisma.vendorProfile.create({
      data: {
        userId: user.id,
        storeName: STORE.storeName,
        slug: STORE.slug,
        legalName: STORE.legalName,
        phone: '+1 213 555 0100',
        description: 'Built to ride, born to haul — Diesel Dolls apparel for women of strength and grit.',
        status: 'APPROVED',
        approvedAt: new Date(),
      },
    }));

  for (const p of PRODUCTS) {
    // Idempotency: drop the old row (variants/images cascade).
    const existing = await prisma.product.findUnique({ where: { slug: p.slug }, select: { id: true } });
    if (existing) await prisma.product.delete({ where: { id: existing.id } });

    await prisma.product.create({
      data: {
        vendorId: vendor.id,
        categoryId: category.id,
        slug: p.slug,
        title: p.title,
        description: `Black heavyweight hoodie with the ${p.title.replace(' Hoodie', '')} front print. 100% cotton fleece, unisex fit, printed in the USA.`,
        fabric: '100% cotton fleece, 320 gsm',
        brandLabel: STORE.storeName,
        basePricePaisa: PRICE_USD,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        sizesCsv: SIZES.join(','),
        colorsCsv: 'Black',
        images: { create: [{ url: p.image, alt: p.title, sortOrder: 0 }] },
        variants: {
          create: SIZES.map((size) => ({
            size,
            color: 'Black',
            sku: `${p.slug}-${size}-blk`.toUpperCase(),
            priceDeltaPaisa: 0,
            stock: 100,
            active: true,
          })),
        },
      },
    });
    console.log(`  ✓ ${p.title} (${p.slug})`);
  }
  console.log(`Imported ${PRODUCTS.length} products under ${STORE.storeName} (${STORE.slug}) in category ${CATEGORY_SLUG}.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('IMPORT FAILED', e);
  process.exit(1);
});