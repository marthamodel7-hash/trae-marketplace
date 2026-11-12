/* eslint-disable no-console */
// Additive fixture: three PENDING vendor applications for the admin review queue.
// Does NOT wipe anything. Run: npx tsx prisma/seed-applications.ts
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { encryptSecret } from '../src/lib/crypto';
import { dollarsToCents } from '../src/lib/money';

const prisma = new PrismaClient();
const PW = 'Password123!';

function svgFor(title: string, hue: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="hsl(${hue},22%,14%)"/><stop offset="1" stop-color="hsl(${hue + 30},28%,22%)"/>
  </linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <text x="50%" y="46%" text-anchor="middle" fill="#e8e8e4" font-family="Georgia,serif" font-size="44" letter-spacing="2">${title.slice(0, 22)}</text>
  <text x="50%" y="54%" text-anchor="middle" fill="#8a8a92" font-family="sans-serif" font-size="20">Diesel Dolls dev placeholder · pending application</text>
</svg>`;
}

type SeedProduct = { title: string; cat: string; priceUsd: number; fabric: string; sizes: string[]; colors: string[]; stock: number; desc: string };

const applicants: {
  store: string; slug: string; legal: string; city: string; email: string; cnic: string; iban: string;
  note: string; products: SeedProduct[];
}[] = [
  {
    store: 'Chenille Cartel', slug: 'chenille-cartel', legal: 'Ayesha Noor', city: 'New York',
    email: 'ayesha@chenillecartel.pk', cnic: '35202-1234567-1', iban: 'PK36SCBL0000001111111201',
    note: 'Women-led small-batch label; first collection ready for review.',
    products: [
      { title: 'Cartel Logo Boxy Hoodie — Sand', cat: 'hoodies', priceUsd: 89, fabric: '450gsm loopback cotton', sizes: ['S', 'M', 'L', 'XL'], colors: ['Sand', 'Jet'], stock: 20, desc: 'Heavyweight loopback hoodie with puff-print chest logo. Sample batch of 20.' },
      { title: 'Wide Review Cargo — Olive', cat: 'cargo-pants', priceUsd: 74, fabric: 'Ripstop cotton', sizes: ['S', 'M', 'L'], colors: ['Olive'], stock: 14, desc: 'Six-pocket ripstop cargo with adjustable hem cords.' },
    ],
  },
  {
    store: 'Tuck & Tension', slug: 'tuck-tension', legal: 'Faisal Karim', city: 'Los Angeles',
    email: 'faisal@tucktension.pk', cnic: '35102-7654321-4', iban: 'PK02BAHL0000003333001',
    note: 'Tailoring-trained founder pivoting to streetwear; NTN registration attached.',
    products: [
      { title: 'Deconstructed Overshirt — Charcoal', cat: 'jackets', priceUsd: 110, fabric: 'Wool-blend flannel', sizes: ['M', 'L', 'XL'], colors: ['Charcoal', 'Ink'], stock: 12, desc: 'Raw-edge overshirt with exposed placket stitching.' },
      { title: 'Seam Line Tee — Ecru', cat: 'graphic-tees', priceUsd: 35, fabric: '220gsm cotton', sizes: ['S', 'M', 'L', 'XL'], colors: ['Ecru'], stock: 40, desc: 'Minimal side-seam graphic print on a structured ecru body.' },
    ],
  },
  {
    store: 'Neon Mazar', slug: 'neon-mazar', legal: 'Hina Sahib', city: 'Austin',
    email: 'hina@neonmazar.pk', cnic: '31202-5551234-8', iban: 'PK18MEBL0000007777002',
    note: 'Shrine-inspired prints in neon palettes; applying with a single hero product.',
    products: [
      { title: 'Mazar Light Oversized Tee — Black/Neon', cat: 'oversized-tees', priceUsd: 38, fabric: '240gsm combed cotton', sizes: ['M', 'L', 'XL'], colors: ['Black'], stock: 30, desc: 'Drop-shoulder tee with neon shrine-lights back print.' },
    ],
  },
];

async function main() {
  console.log('Adding 3 PENDING vendor applications (additive, no wipe)…');
  if (await prisma.vendorProfile.findUnique({ where: { slug: 'chenille-cartel' } })) {
    throw new Error('Application fixtures already exist. This script is one-shot.');
  }

  const hash = await bcrypt.hash(PW, 12);
  const cats = await prisma.category.findMany({ select: { id: true, slug: true } });
  const categoryMap = new Map(cats.map((c) => [c.slug, c.id]));

  fs.mkdirSync(path.join('public', 'products'), { recursive: true });
  fs.mkdirSync(path.join('storage', 'private'), { recursive: true });

  for (const [i, a] of applicants.entries()) {
    const user = await prisma.user.create({
      data: { email: a.email, name: `${a.legal} (dev fixture)`, passwordHash: hash, role: 'VENDOR', phone: `+1 512 555 700${i}0`, status: 'PENDING' },
    });
    const profile = await prisma.vendorProfile.create({
      data: {
        userId: user.id, storeName: a.store, slug: a.slug, legalName: a.legal,
        phone: user.phone ?? '', description: `${a.store} — ${a.note} (Dev fixture content)`,
        businessAddress: `Studio 7, ${a.city}, USA`,
        cnicNumber: encryptSecret(a.cnic), bankAccountTitle: `${a.legal} / ${a.store}`,
        iban: encryptSecret(a.iban), bankName: 'Bank of Punjab', status: 'PENDING', commissionBps: null,
      },
    });
    const app = await prisma.vendorApplication.create({
      data: { vendorId: profile.id, status: 'PENDING', submittedData: JSON.stringify({ storeName: a.store, city: a.city, legalName: a.legal, initialProducts: a.products.length, note: a.note }) },
    });

    for (const [type, key] of [['CNIC_FRONT', 'cnic-front'], ['CNIC_BACK', 'cnic-back'], ['BANK_PROOF', 'bank-proof']] as const) {
      const storageKey = `${profile.id}/${type}-${crypto.randomBytes(4).toString('hex')}.txt`;
      fs.mkdirSync(path.join('storage', 'private', profile.id), { recursive: true });
      fs.writeFileSync(path.join('storage', 'private', storageKey), `Diesel Dolls dev fixture — ${type} placeholder for ${a.store}. Not a real document.\n`);
      await prisma.vendorDocument.create({ data: { vendorId: profile.id, type, storageKey, fileName: `${a.slug}-${key}.txt`, mime: 'text/plain', sizeBytes: 96 } });
    }

    for (const p of a.products) {
      const categoryId = categoryMap.get(p.cat);
      if (!categoryId) throw new Error(`Category slug not found in DB: ${p.cat}`);
      let slug = p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (await prisma.product.findFirst({ where: { slug } })) slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;
      const imgFile = `${slug}.svg`;
      fs.writeFileSync(path.join('public', 'products', imgFile), svgFor(p.title, (p.title.length * 53) % 360));
      await prisma.product.create({
        data: {
          vendorId: profile.id, categoryId, slug, title: p.title, description: p.desc, fabric: p.fabric,
          basePricePaisa: dollarsToCents(p.priceUsd), status: 'PENDING',
          sizesCsv: p.sizes.join(','), colorsCsv: p.colors.join(','), applicationId: app.id,
          images: { create: [{ url: `/products/${imgFile}`, alt: p.title }] },
          variants: {
            create: p.sizes.flatMap((s) => p.colors.map((c) => ({
              size: s, color: c, sku: `${slug.slice(0, 8).toUpperCase()}-${s}-${c.slice(0, 3).toUpperCase()}`, stock: p.stock, priceDeltaPaisa: 0,
            }))),
          },
        },
      });
    }
    console.log(`  ✓ ${a.store} — application + ${a.products.length} pending products (${a.email})`);
  }
  console.log('Done. Admin review queue now has 4 pending applications (3 new + Signal Weft).');
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
