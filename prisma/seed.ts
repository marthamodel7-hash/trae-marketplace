/* eslint-disable no-console */
// Dev seed for the Diesel Dolls marketplace (US storefront, USD prices). Run: npm run db:seed
// Creates labeled development fixtures — not real businesses, payments or shipments.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { encryptSecret } from '../src/lib/crypto';
import { dollarsToCents } from '../src/lib/money';

const prisma = new PrismaClient();

const PW = process.env.SEED_PASSWORD ?? 'Password123!'; // override with SEED_PASSWORD outside local dev
if (process.env.NODE_ENV === 'production' && !process.env.SEED_PASSWORD) {
  console.warn('WARNING: seeding with the default demo password. Set SEED_PASSWORD before seeding a public deployment.');
}

function svgFor(title: string, tag: string, hue: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="hsl(${hue},22%,14%)"/><stop offset="1" stop-color="hsl(${hue + 30},28%,22%)"/>
  </linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <text x="50%" y="46%" text-anchor="middle" fill="#e8e8e4" font-family="Georgia,serif" font-size="44" letter-spacing="2">${title.slice(0, 22)}</text>
  <text x="50%" y="54%" text-anchor="middle" fill="#8a8a92" font-family="sans-serif" font-size="20">${tag} · dev placeholder image</text>
</svg>`;
}

async function main() {
  console.log('Seeding Diesel Dolls (dev fixtures only)…');
  // Dev-only wipe: truncate every public table at once — FK-order-independent.
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    select tablename from pg_tables where schemaname = 'public'`;
  if (tables.length > 0) {
    const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
    await prisma.$executeRawUnsafe(`truncate table ${list} restart identity cascade`);
  }

  const hash = await bcrypt.hash(PW, 12);

  // ---- platform settings ----
  const settings: Record<string, unknown> = {
    'commission.default.bps': 1000,
    'commission.excludeShipping': true,
    'settlement.returnWindowDays': 7,
    'payment.methods.enabled': ['COD', 'BANK_TRANSFER'],
    'payment.bank.instructions':
      'Transfer to Diesel Dolls Marketplace (Chase Bank), Account Title: Diesel Dolls Marketplace LLC, Account: 0001234567 (dev placeholder — configure the real account before launch). Include your order number in the reference.',
    'returns.policyDays': 30,
    'returns.policyText':
      'Items may be returned within 30 days of delivery if unworn, unwashed, with tags attached. Final-sale items are excluded. Refunds are issued to the original payment method within 5–7 business days of approval.',
    'shipping.freeOverPaisa': 15000, // $150
    'shipping.defaultService': 'standard',
    'vendor.docsRequired': ['CNIC_FRONT', 'CNIC_BACK'],
    'order.sequence': 0,
    'platform.name': 'Diesel Dolls',
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.platformSetting.upsert({ where: { key }, update: { value: JSON.stringify(value) }, create: { key, value: JSON.stringify(value) } });
  }

  // ---- categories ----
  const cats = [
    { name: 'Oversized Tees', slug: 'oversized-tees' },
    { name: 'Hoodies', slug: 'hoodies' },
    { name: 'Graphic Tees', slug: 'graphic-tees' },
    { name: 'Cargo & Pants', slug: 'cargo-pants' },
    { name: 'Jackets', slug: 'jackets' },
    { name: 'Accessories', slug: 'accessories' },
  ];
  const categoryMap = new Map<string, string>();
  for (const [i, c] of cats.entries()) {
    const row = await prisma.category.create({ data: { ...c, sortOrder: i } });
    categoryMap.set(c.slug, row.id);
  }

  // ---- courier (sandbox only, honestly labeled) ----
  const courier = await prisma.courierProvider.create({
    data: {
      code: 'SANDBOX',
      name: 'Sandbox Courier (dev only — not a real carrier)',
      active: true,
      config: JSON.stringify({ sandbox: true }),
      services: {
        create: [
          {
            code: 'standard',
            name: 'Standard 5–7 business days',
            etaDays: 6,
            baseRatePaisa: 899, // $8.99
            perKgPaisa: 250, // $2.50 / kg
            shippingRates: {
              create: [
                { zone: 'Los Angeles', ratePaisa: 899 },
                { zone: 'New York', ratePaisa: 999 },
                { zone: 'Houston', ratePaisa: 1099 },
                { zone: 'ALL', ratePaisa: 1199 },
              ],
            },
          },
          {
            code: 'express',
            name: 'Express 2–3 business days',
            etaDays: 2,
            baseRatePaisa: 1499, // $14.99
            perKgPaisa: 350, // $3.50 / kg
            shippingRates: { create: [{ zone: 'ALL', ratePaisa: 1499 }] },
          },
        ],
      },
    },
  });

  await prisma.commissionRule.create({
    data: { scope: 'PLATFORM', rateBps: 1000, active: true },
  });

  // ---- users ----
  const admin = await prisma.user.create({
    data: { email: 'admin@trae.pk', name: 'Marketplace Admin', passwordHash: hash, role: 'ADMIN', phone: '+1 213 555 0100' },
  });
  const customers = await Promise.all(
    ['sara', 'hamza', 'ayesha'].map((n, i) =>
      prisma.user.create({
        data: {
          email: `${n}@example.com`,
          name: n[0].toUpperCase() + n.slice(1) + ' (dev fixture)',
          passwordHash: hash,
          role: 'CUSTOMER',
          phone: `+1 310 555 010${i}`,
        },
      }),
    ),
  );
  await prisma.address.create({
    data: {
      userId: customers[0].id,
      recipient: 'Sara Khan',
      phone: '+1 213 555 0147',
      line1: '412 Sunset Blvd Apt 7',
      city: 'Los Angeles',
      province: 'California',
      postalCode: '90026',
      isDefault: true,
    },
  });

  fs.mkdirSync(path.join('public', 'products'), { recursive: true });

  type SeedProduct = {
    title: string;
    cat: string;
    priceUsd: number;
    compareUsd?: number;
    fabric: string;
    sizes: string[];
    colors: string[];
    stock: number;
    desc: string;
  };
  const vendorsSeed: { store: string; slug: string; legal: string; city: string; status: string; commissionBps: number | null; products: SeedProduct[] }[] = [
    {
      store: 'Concrete Stitch',
      slug: 'concrete-stitch',
      legal: 'Bilal Ahmed',
      city: 'Los Angeles',
      status: 'APPROVED',
      commissionBps: 800,
      products: [
        { title: 'Heavyweight Box Tee — Bone', cat: 'oversized-tees', priceUsd: 38, compareUsd: 45, fabric: '240gsm combed cotton', sizes: ['S', 'M', 'L', 'XL'], colors: ['Bone', 'Charcoal'], stock: 40, desc: 'A drop-shoulder, boxy-cut heavyweight tee with a clean ribbed collar. Pre-shrunk and garment-dyed for a lived-in feel from day one.' },
        { title: 'Nightshift Hoodie — Jet', cat: 'hoodies', priceUsd: 85, fabric: '480gsm brushed fleece', sizes: ['M', 'L', 'XL'], colors: ['Jet', 'Ash'], stock: 25, desc: 'Oversized 480gsm fleece with a double-layer hood, kangaroo pocket and raglan sleeves. Built for winter streets.' },
        { title: 'Utility Cargo — Olive', cat: 'cargo-pants', priceUsd: 64, fabric: 'Ripstop cotton twill', sizes: ['30', '32', '34', '36'], colors: ['Olive', 'Black'], stock: 30, desc: 'Six-pocket ripstop cargo with adjustable hem straps and a relaxed tapered fit.' },
        { title: 'Static Noise Graphic Tee', cat: 'graphic-tees', priceUsd: 34, fabric: '200gsm ring-spun cotton', sizes: ['S', 'M', 'L', 'XL'], colors: ['Washed Black'], stock: 60, desc: 'Distorted signal-print on a relaxed ring-spun base. Screen-printed with water-based inks.' },
      ],
    },
    {
      store: 'Monogram Club',
      slug: 'monogram-club',
      legal: 'Hina Raza',
      city: 'New York',
      status: 'APPROVED',
      commissionBps: null,
      products: [
        { title: 'Signature Logo Tee — Ivory', cat: 'graphic-tees', priceUsd: 32, fabric: '190gsm cotton jersey', sizes: ['S', 'M', 'L', 'XL', 'XXL'], colors: ['Ivory', 'Slate'], stock: 80, desc: 'Embroidered chest monogram on a true-to-size jersey tee. The house staple.' },
        { title: 'Campus Zip Hoodie — Navy', cat: 'hoodies', priceUsd: 92, compareUsd: 98, fabric: 'French terry', sizes: ['M', 'L', 'XL'], colors: ['Navy'], stock: 18, desc: 'Full-zip french terry hoodie with storm flaps and tonal hardware.' },
        { title: 'Heritage Overshirt — Oatmeal', cat: 'jackets', priceUsd: 72, fabric: 'Cotton corduroy', sizes: ['S', 'M', 'L', 'XL'], colors: ['Oatmeal'], stock: 22, desc: 'Corduroy overshirt with dual chest pockets — a layering piece between seasons.' },
        { title: 'Everyday Cap — Black', cat: 'accessories', priceUsd: 24, fabric: 'Brushed twill', sizes: ['OS'], colors: ['Black', 'Sand'], stock: 100, desc: 'Six-panel brushed twill cap with embroidered mark and adjustable strap.' },
      ],
    },
    {
      store: 'Third Floor',
      slug: 'third-floor',
      legal: 'Usman Tariq',
      city: 'Chicago',
      status: 'APPROVED',
      commissionBps: 1200,
      products: [
        { title: 'Blank Slate Oversized Tee — Fog', cat: 'oversized-tees', priceUsd: 36, fabric: '230gsm cotton', sizes: ['M', 'L', 'XL'], colors: ['Fog', 'Jet', 'Moss'], stock: 55, desc: 'The perfect blank: slightly cropped body, wide sleeves, no print. Wear it loud or quiet.' },
        { title: 'Cloudwear Hoodie — Dove', cat: 'hoodies', priceUsd: 95, fabric: 'Recycled cotton blend', sizes: ['S', 'M', 'L', 'XL'], colors: ['Dove'], stock: 12, desc: 'Buttery recycled-blend fleece, drop shoulders, hidden phone pocket inside the kangaroo.' },
        { title: 'Wide-Leg Technical Pant', cat: 'cargo-pants', priceUsd: 68, fabric: '4-way stretch twill', sizes: ['S', 'M', 'L'], colors: ['Graphite'], stock: 26, desc: 'Fluid wide-leg silhouette in matte stretch twill with zip-back pockets.' },
      ],
    },
    {
      store: 'Signal Weft',
      slug: 'signal-weft',
      legal: 'Zara Iqbal',
      city: 'Houston',
      status: 'PENDING', // awaiting admin review — used to exercise moderation queue
      commissionBps: null,
      products: [
        { title: 'Grid Pattern Boxy Tee', cat: 'graphic-tees', priceUsd: 34, fabric: '210gsm cotton', sizes: ['S', 'M', 'L', 'XL'], colors: ['Ecru'], stock: 35, desc: 'Engineered grid jacquard on a boxy template. Awaiting first-collection approval.' },
        { title: 'Transit Jacket — Storm', cat: 'jackets', priceUsd: 120, fabric: 'Waxed cotton', sizes: ['M', 'L', 'XL'], colors: ['Storm', 'Black'], stock: 10, desc: 'Waxed cotton field jacket, storm-proof seams, interior media pocket.' },
      ],
    },
  ];

  const created = { vendors: [] as typeof vendorsSeed, products: 0 };
  const productIdsByVendor = new Map<string, string[]>();

  for (const [vi, v] of vendorsSeed.entries()) {
    const user = await prisma.user.create({
      data: {
        email: `vendor${vi + 1}@${v.slug.replace(/-/g, '')}.pk`,
        name: v.legal + ' (dev fixture)',
        passwordHash: hash,
        role: 'VENDOR',
        phone: `+1 323 555 400${vi}`,
        status: v.status === 'APPROVED' ? 'ACTIVE' : 'PENDING',
      },
    });
    const profile = await prisma.vendorProfile.create({
      data: {
        userId: user.id,
        storeName: v.store,
        slug: v.slug,
        legalName: v.legal,
        phone: `+1 323 555 400${vi}`,
        description: `${v.store} — independent streetwear label from ${v.city}. Small batches, heavyweight fabrics. (Dev fixture content)`,
        businessAddress: `Unit 3, ${v.city}, USA`,
        cnicNumber: encryptSecret(`35${vi}101-${1000000 + vi}-1`),
        bankAccountTitle: `${v.legal} / ${v.store}`,
        iban: encryptSecret(`PK36SCBL000000${11111110 + vi}`),
        bankName: 'standard Chartered',
        status: v.status,
        commissionBps: v.commissionBps,
        approvedAt: v.status === 'APPROVED' ? new Date(Date.now() - 90 * 864e5) : null,
      },
    });
    if (v.status === 'APPROVED') {
      await prisma.vendorBankAccount.create({
        data: { vendorId: profile.id, title: `${v.legal} / ${v.store}`, bankName: 'SCB', iban: encryptSecret(`PK36SCBL000000${11111110 + vi}`), isCurrent: true },
      });
    } else {
      const app = await prisma.vendorApplication.create({
        data: { vendorId: profile.id, status: 'PENDING', submittedData: JSON.stringify({ storeName: v.store, city: v.city, initialProducts: v.products.length }) },
      });
      // link pending products to the application
      for (const p of v.products) {
        const prod = await createProduct(profile.id, categoryMap.get(p.cat)!, p, 'PENDING', app.id);
        productIdsByVendor.set(profile.id, [...(productIdsByVendor.get(profile.id) ?? []), prod.id]);
      }
    }
    if (v.status === 'APPROVED') {
      for (const p of v.products) {
        const prod = await createProduct(profile.id, categoryMap.get(p.cat)!, p, 'PUBLISHED');
        productIdsByVendor.set(profile.id, [...(productIdsByVendor.get(profile.id) ?? []), prod.id]);
      }
    }
    created.vendors.push(v);
    created.products += v.products.length;
  }

  async function createProduct(vendorId: string, categoryId: string, p: SeedProduct, status: string, applicationId?: string) {
    const slugBase = `${p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    let slug = slugBase;
    if (await prisma.product.findFirst({ where: { slug } })) slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
    const hue = (p.title.length * 37) % 360;
    const imgFile = `${slug}.svg`;
    fs.writeFileSync(path.join('public', 'products', imgFile), svgFor(p.title, 'Diesel Dolls dev placeholder', hue));
    const product = await prisma.product.create({
      data: {
        vendorId,
        categoryId,
        slug,
        title: p.title,
        description: p.desc,
        fabric: p.fabric,
        brandLabel: undefined,
        basePricePaisa: dollarsToCents(p.priceUsd),
        compareAtPaisa: p.compareUsd ? dollarsToCents(p.compareUsd) : null,
        status,
        sizesCsv: p.sizes.join(','),
        colorsCsv: p.colors.join(','),
        applicationId: applicationId ?? null,
        publishedAt: status === 'PUBLISHED' ? new Date(Date.now() - 20 * 864e5) : null,
        images: { create: [{ url: `/products/${imgFile}`, alt: p.title }] },
        variants: {
          create: p.sizes.flatMap((s) => p.colors.map((c) => ({ size: s, color: c, sku: `${slug.slice(0, 8).toUpperCase()}-${s}-${c.slice(0, 3).toUpperCase()}`, stock: p.stock, priceDeltaPaisa: 0 }))),
        },
      },
    });
    return product;
  }

  console.log(`  ✓ ${created.vendors.length} vendors, ${created.products} products, ${cats.length} categories`);
  console.log(`  ✓ users: admin@trae.pk / vendor1@concretestitch.pk … / sara@example.com — password: ${process.env.SEED_PASSWORD ? '(set via SEED_PASSWORD)' : 'Password123!'}`);

  // NOTE: order/payment/ledger fixtures are added in a second phase (seed-orders.ts)
  // so they can reuse the real checkout service once built.
  console.log('Seed complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
