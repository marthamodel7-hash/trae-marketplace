/* eslint-disable no-console */
// Dev seed for TRAЕ marketplace. Run: npm run db:seed
// Creates labeled development fixtures — not real businesses, payments or shipments.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { encryptSecret } from '../src/lib/crypto';
import { rupeesToPaisa } from '../src/lib/money';

const prisma = new PrismaClient();

const PW = 'Password123!'; // dev-only password for all seeded accounts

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
  console.log('Seeding TRAЕ (dev fixtures only)…');
  await prisma.session.deleteMany({});
  await prisma.ledgerEntry.deleteMany({});
  await prisma.payoutRequest.deleteMany({});
  await prisma.codCollection.deleteMany({});
  await prisma.codReconciliation.deleteMany({});
  await prisma.trackingEvent.deleteMany({});
  await prisma.shipment.deleteMany({});
  await prisma.vendorOrderItem.deleteMany({});
  await prisma.vendorOrder.deleteMany({});
  await prisma.orderStatusEvent.deleteMany({});
  await prisma.orderItem.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.refund.deleteMany({});
  await prisma.returnRequest.deleteMany({});
  await prisma.cartItem.deleteMany({});
  await prisma.cart.deleteMany({});
  await prisma.wishlistItem.deleteMany({});
  await prisma.wishlist.deleteMany({});
  await prisma.productVersion.deleteMany({});
  await prisma.productImage.deleteMany({});
  await prisma.productVariant.deleteMany({});
  await prisma.product.deleteMany({});
  await prisma.vendorDocument.deleteMany({});
  await prisma.vendorBankAccount.deleteMany({});
  await prisma.vendorApplicationReview.deleteMany({});
  await prisma.vendorApplication.deleteMany({});
  await prisma.vendorProfile.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.notification.deleteMany({});
  await prisma.address.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.category.deleteMany({});
  await prisma.courierProvider.deleteMany({});
  await prisma.commissionRule.deleteMany({});
  await prisma.shippingRate.deleteMany({});
  await prisma.courierService.deleteMany({});

  const hash = await bcrypt.hash(PW, 12);

  // ---- platform settings ----
  const settings: Record<string, unknown> = {
    'commission.default.bps': 1000,
    'commission.excludeShipping': true,
    'settlement.returnWindowDays': 7,
    'payment.methods.enabled': ['COD', 'BANK_TRANSFER'],
    'payment.bank.instructions':
      'Transfer to TRADE Marketplace, HBL, Account Title: TRADE Marketplace (Pvt) Ltd, IBAN: PK36HBBN00100012345601 (dev placeholder). Put your order number in the reference.',
    'returns.policyDays': 7,
    'returns.policyText':
      'Return unworn items with tags within 7 days of delivery. Innerwear and final-sale items are excluded. Refunds are issued to the original payment method within 10 working days of approval.',
    'shipping.freeOverPaisa': rupeesToPaisa(5000),
    'shipping.defaultService': 'standard',
    'vendor.docsRequired': ['CNIC_FRONT', 'CNIC_BACK'],
    'order.sequence': 0,
    'platform.name': 'TRAЕ',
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
            name: 'Standard 48h',
            etaDays: 3,
            baseRatePaisa: rupeesToPaisa(199),
            perKgPaisa: rupeesToPaisa(60),
            shippingRates: {
              create: [
                { zone: 'Karachi', ratePaisa: rupeesToPaisa(199) },
                { zone: 'Lahore', ratePaisa: rupeesToPaisa(219) },
                { zone: 'Islamabad', ratePaisa: rupeesToPaisa(229) },
                { zone: 'ALL', ratePaisa: rupeesToPaisa(249) },
              ],
            },
          },
          {
            code: 'express',
            name: 'Express 24h',
            etaDays: 1,
            baseRatePaisa: rupeesToPaisa(349),
            perKgPaisa: rupeesToPaisa(90),
            shippingRates: { create: [{ zone: 'ALL', ratePaisa: rupeesToPaisa(349) }] },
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
    data: { email: 'admin@trae.pk', name: 'Marketplace Admin', passwordHash: hash, role: 'ADMIN', phone: '+92 300 1110001' },
  });
  const customers = await Promise.all(
    ['sara', 'hamza', 'ayesha'].map((n, i) =>
      prisma.user.create({
        data: {
          email: `${n}@example.com`,
          name: n[0].toUpperCase() + n.slice(1) + ' (dev fixture)',
          passwordHash: hash,
          role: 'CUSTOMER',
          phone: `+92 32${i} 700000${i}`,
        },
      }),
    ),
  );
  await prisma.address.create({
    data: {
      userId: customers[0].id,
      recipient: 'Sara Khan',
      phone: '+92 320 7000000',
      line1: 'House 12, Street 4, DHA Phase 5',
      city: 'Lahore',
      province: 'Punjab',
      isDefault: true,
    },
  });

  fs.mkdirSync(path.join('public', 'products'), { recursive: true });

  type SeedProduct = {
    title: string;
    cat: string;
    priceRs: number;
    compareRs?: number;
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
      city: 'Karachi',
      status: 'APPROVED',
      commissionBps: 800,
      products: [
        { title: 'Heavyweight Box Tee — Bone', cat: 'oversized-tees', priceRs: 2450, compareRs: 2950, fabric: '240gsm combed cotton', sizes: ['S', 'M', 'L', 'XL'], colors: ['Bone', 'Charcoal'], stock: 40, desc: 'A drop-shoulder, boxy-cut heavyweight tee with a clean ribbed collar. Pre-shrunk and garment-dyed for a lived-in feel from day one.' },
        { title: 'Nightshift Hoodie — Jet', cat: 'hoodies', priceRs: 5900, fabric: '480gsm brushed fleece', sizes: ['M', 'L', 'XL'], colors: ['Jet', 'Ash'], stock: 25, desc: 'Oversized 480gsm fleece with a double-layer hood, kangaroo pocket and raglan sleeves. Built for winter streets.' },
        { title: 'Utility Cargo — Olive', cat: 'cargo-pants', priceRs: 4250, fabric: 'Ripstop cotton twill', sizes: ['30', '32', '34', '36'], colors: ['Olive', 'Black'], stock: 30, desc: 'Six-pocket ripstop cargo with adjustable hem straps and a relaxed tapered fit.' },
        { title: 'Static Noise Graphic Tee', cat: 'graphic-tees', priceRs: 2100, fabric: '200gsm ring-spun cotton', sizes: ['S', 'M', 'L', 'XL'], colors: ['Washed Black'], stock: 60, desc: 'Distorted signal-print on a relaxed ring-spun base. Screen-printed with water-based inks.' },
      ],
    },
    {
      store: 'Monogram Club',
      slug: 'monogram-club',
      legal: 'Hina Raza',
      city: 'Lahore',
      status: 'APPROVED',
      commissionBps: null,
      products: [
        { title: 'Signature Logo Tee — Ivory', cat: 'graphic-tees', priceRs: 1950, fabric: '190gsm cotton jersey', sizes: ['S', 'M', 'L', 'XL', 'XXL'], colors: ['Ivory', 'Slate'], stock: 80, desc: 'Embroidered chest monogram on a true-to-size jersey tee. The house staple.' },
        { title: 'Campus Zip Hoodie — Navy', cat: 'hoodies', priceRs: 6400, compareRs: 7200, fabric: 'French terry', sizes: ['M', 'L', 'XL'], colors: ['Navy'], stock: 18, desc: 'Full-zip french terry hoodie with storm flaps and tonal hardware.' },
        { title: 'Heritage Overshirt — Oatmeal', cat: 'jackets', priceRs: 5100, fabric: 'Cotton corduroy', sizes: ['S', 'M', 'L', 'XL'], colors: ['Oatmeal'], stock: 22, desc: 'Corduroy overshirt with dual chest pockets — a layering piece between seasons.' },
        { title: 'Everyday Cap — Black', cat: 'accessories', priceRs: 1200, fabric: 'Brushed twill', sizes: ['OS'], colors: ['Black', 'Sand'], stock: 100, desc: 'Six-panel brushed twill cap with embroidered mark and adjustable strap.' },
      ],
    },
    {
      store: 'Third Floor',
      slug: 'third-floor',
      legal: 'Usman Tariq',
      city: 'Islamabad',
      status: 'APPROVED',
      commissionBps: 1200,
      products: [
        { title: 'Blank Slate Oversized Tee — Fog', cat: 'oversized-tees', priceRs: 2250, fabric: '230gsm cotton', sizes: ['M', 'L', 'XL'], colors: ['Fog', 'Jet', 'Moss'], stock: 55, desc: 'The perfect blank: slightly cropped body, wide sleeves, no print. Wear it loud or quiet.' },
        { title: 'Cloudwear Hoodie — Dove', cat: 'hoodies', priceRs: 6800, fabric: 'Recycled cotton blend', sizes: ['S', 'M', 'L', 'XL'], colors: ['Dove'], stock: 12, desc: 'Buttery recycled-blend fleece, drop shoulders, hidden phone pocket inside the kangaroo.' },
        { title: 'Wide-Leg Technical Pant', cat: 'cargo-pants', priceRs: 4800, fabric: '4-way stretch twill', sizes: ['S', 'M', 'L'], colors: ['Graphite'], stock: 26, desc: 'Fluid wide-leg silhouette in matte stretch twill with zip-back pockets.' },
      ],
    },
    {
      store: 'Signal Weft',
      slug: 'signal-weft',
      legal: 'Zara Iqbal',
      city: 'Rawalpindi',
      status: 'PENDING', // awaiting admin review — used to exercise moderation queue
      commissionBps: null,
      products: [
        { title: 'Grid Pattern Boxy Tee', cat: 'graphic-tees', priceRs: 2050, fabric: '210gsm cotton', sizes: ['S', 'M', 'L', 'XL'], colors: ['Ecru'], stock: 35, desc: 'Engineered grid jacquard on a boxy template. Awaiting first-collection approval.' },
        { title: 'Transit Jacket — Storm', cat: 'jackets', priceRs: 8900, fabric: 'Waxed cotton', sizes: ['M', 'L', 'XL'], colors: ['Storm', 'Black'], stock: 10, desc: 'Waxed cotton field jacket, storm-proof seams, interior media pocket.' },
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
        phone: `+92 33${vi} 400000${vi}`,
        status: v.status === 'APPROVED' ? 'ACTIVE' : 'PENDING',
      },
    });
    const profile = await prisma.vendorProfile.create({
      data: {
        userId: user.id,
        storeName: v.store,
        slug: v.slug,
        legalName: v.legal,
        phone: `+92 33${vi} 400000${vi}`,
        description: `${v.store} — independent streetwear label from ${v.city}. Small batches, heavyweight fabrics. (Dev fixture content)`,
        businessAddress: `Workshop 3, ${v.city}, Pakistan`,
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
        const prod = await createProduct(profile.id, categoryMap.get(p.cat)!, p, 'PENDING', app.id, vi);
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
    fs.writeFileSync(path.join('public', 'products', imgFile), svgFor(p.title, 'TRAЕ dev placeholder', hue));
    const product = await prisma.product.create({
      data: {
        vendorId,
        categoryId,
        slug,
        title: p.title,
        description: p.desc,
        fabric: p.fabric,
        brandLabel: undefined,
        basePricePaisa: rupeesToPaisa(p.priceRs),
        compareAtPaisa: p.compareRs ? rupeesToPaisa(p.compareRs) : null,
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
  console.log('  ✓ users: admin@trae.pk / vendor1@concretestitch.pk … / sara@example.com — password: Password123!');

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
