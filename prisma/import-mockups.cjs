/**
 * Imports the "All Mockups" hoodie catalogue (44 designs) into the storefront.
 *
 * Source layout (each folder = one design) — extract "All Mockups.zip" first:
 *   <n>/<design>.png|jpg     front print art
 *   <n>/Back.png             back print art
 *   <n>/comfort-colors-hoodie-mockup-*.png   worn front mockup (~10MB, optimised on import)
 *
 * Images are written to public/products/*.webp so they ship with the app; already
 * optimised files are skipped, so re-running into another database is fast.
 * Idempotent: products are deleted and recreated by slug.
 *
 * Usage:
 *   node prisma/import-mockups.cjs [sourceDir]
 */
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const sharp = require('sharp');

const SRC = process.argv[2];
const OUT_DIR = path.join(process.cwd(), 'public', 'products');
const prisma = new PrismaClient();

const PRICE = 5999; // $59.99
const SIZES = ['S', 'M', 'L', 'XL', '2XL'];

/** folder -> product title. Families are grouped by their visible tagline. */
const TITLES = {
  1: 'Good Girls Drive Big Things — Trucker Cap',
  2: 'Good Girls Drive Big Things — Wings & Roses',
  3: 'Good Girls Drive Big Things — On The Harley',
  4: 'Good Girls Drive Big Things — Sunset Stand',
  5: 'Built To Ride Born To Haul — Long Haul Copy',
  6: 'Built To Ride Born To Haul — Twin Rigs',
  7: 'Built To Ride Born To Haul — Redline',
  8: 'Diesel Dolls — Convoy At Dawn',
  9: 'Over Size Load — Lightning',
  10: 'Over Size Load — Red Combine',
  11: 'Over Size Load — Skull Rig',
  12: 'Diesel Dolls — Eagle Pass',
  13: 'Diesel Dolls — Chrome Skull & Roses',
  14: 'Built To Ride Born To Haul — Twin Bikes',
  15: 'Diesel Dolls — Two Harleys Flag',
  16: 'Diesel Dolls — Chrome Rig Flag',
  17: 'Same Roads Bolder Babes — Sunset Rig',
  18: 'Trucks Country Freedom Badass Dolls — Campfire',
  19: 'Freedom Runs Deep — Bike & Flag',
  20: 'Diesel Dolls — Twin Bikes Red',
  21: 'Diesel Dolls — Pink Chrome Wordmark',
  22: 'Outlaws — Twin Rigs',
  23: 'Diesel Dolls — Torn Flag',
  24: 'Trucks Country Freedom Badass Dolls — Bonfire',
  25: 'Built Different Driven By Freedom — Eagle',
  26: 'Built Different Driven By Freedom — Eagle Wings',
  27: 'Built Different Driven By Freedom — Eagle Spread',
  28: 'Good Girls Drive Big Things — Dusk Cap',
  29: 'Good Girls Drive Big Things — Pink Skyline',
  30: 'Outlaws — Red Skyline',
  31: 'Diesel Dolls — Barbed Wire Flag',
  32: 'Built Different Driven By Freedom — Convoy',
  33: 'Good Girls Drive Big Things — Pink Chrome',
  34: 'Built Different Driven By Freedom — Eagle Skull',
  35: 'Outlaws — Storm Front',
  36: 'Outlaws — Rig & Bikes',
  37: 'Good Girls Drive Big Things — Chrome Cap',
  38: 'Diesel Dolls — Pink Rig & Chopper',
  39: 'Diesel Dolls — Pink Rig Neon',
  40: 'Pink Trucks Country Freedom',
  41: 'Fueled By Freedom — Flag Top',
  42: 'Built Different Driven Harder — Wolf',
  43: 'Same Roads Bolder Babes — Campfire',
  44: 'Built To Ride Born To Haul — Horned Skull',
};

const DESCRIPTIONS = {
  'Good Girls Drive Big Things': 'Pink chrome wordmark over a lit rig and a rider who never takes the back seat. Printed on a heavyweight black hoodie.',
  'Built To Ride Born To Haul': 'Chrome and flame wordmark with the Diesel Dolls creed: built to ride, born to haul. Heavyweight black hoodie.',
  'Over Size Load': 'Flame-lit rig under a lightning sky with the over-size load badge. Heavyweight black hoodie.',
  'Same Roads Bolder Babes': 'Sunset rig and the same roads, bolder babes badge. Heavyweight black hoodie.',
  'Trucks Country Freedom Badass Dolls': 'Campfire glow, country creed, and the truck, country, freedom, badass dolls badge. Heavyweight black hoodie.',
  'Freedom Runs Deep': 'Flag backdrop, deep-running freedom. Heavyweight black hoodie.',
  Outlaws: 'The outlaws emblem: two riders, flag and storm light. Heavyweight black hoodie.',
  'Built Different Driven By Freedom': 'Eagle skull over a burning convoy — built different, driven by freedom. Heavyweight black hoodie.',
  'Built Different Driven Harder': 'Wolf and rider under a storm sky — built different, driven harder. Heavyweight black hoodie.',
  'Fueled By Freedom': 'Flag-bandana rider, fueled by freedom. Heavyweight black hoodie.',
  DEFAULT: 'Diesel Dolls graphic hoodie in heavyweight black fleece with a full-front print.',
};

function descriptionFor(title) {
  const key = Object.keys(DESCRIPTIONS).find((k) => title.startsWith(k));
  return DESCRIPTIONS[key || 'DEFAULT'];
}

function slugFor(n) {
  return `dd-mockup-${String(n).padStart(2, '0')}`;
}

/** Files that hold the front print art (everything except the mockup/Back). */
function isDesignArt(f) {
  return f !== 'Back.png' && !f.startsWith('comfort-colors-hoodie');
}

async function optimise(src, dest, maxWidth) {
  // Re-importing (e.g. into a second database) must not re-encode 132 images.
  if (fs.existsSync(dest)) return fs.statSync(dest).size;
  await sharp(src).resize({ width: maxWidth, withoutEnlargement: true }).webp({ quality: 84 }).toFile(dest);
  return fs.statSync(dest).size;
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!SRC || !fs.existsSync(SRC)) {
    console.error(
      'Source folder required. Extract "All Mockups.zip" and pass its folder, e.g.\n' +
        '  node prisma/import-mockups.cjs "C:\\Users\\ahyaa\\Desktop\\All Mockups"\n' +
        'Already-optimised images in public/products/ are reused, so this only needs' +
        ' the folder listing.',
    );
    process.exit(1);
  }
  const folders = fs
    .readdirSync(SRC)
    .map(Number)
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);

  // house vendor store — resolve by slug first (an earlier import may have
  // created it under a different user), then create if genuinely absent.
  let vendor = await prisma.vendorProfile.findUnique({ where: { slug: 'diesel-dolls' } });
  if (!vendor) {
    const vendorUser =
      (await prisma.user.findFirst({ where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] } } })) ?? (await prisma.user.findFirst());
    if (!vendorUser) throw new Error('No user available to own the house store');
    vendor = await prisma.vendorProfile.create({
      data: {
        userId: vendorUser.id,
        storeName: 'Diesel Dolls',
        slug: 'diesel-dolls',
        legalName: 'Diesel Dolls',
        phone: '+1 213 555 0100',
        description: 'Built to ride, born to haul — Diesel Dolls apparel for women of strength and grit.',
        status: 'APPROVED',
        approvedAt: new Date(),
      },
    });
    console.log('created house store Diesel Dolls (APPROVED)');
  }
  if (vendor.status !== 'APPROVED') {
    await prisma.vendorProfile.update({ where: { id: vendor.id }, data: { status: 'APPROVED', approvedAt: new Date() } });
    console.log('approved existing house store');
  }

  const category = await prisma.category.findFirst({ where: { slug: 'hoodies' } });
  if (!category) throw new Error('Category "hoodies" not found — create it first');

  let created = 0;
  for (const n of folders) {
    const dir = path.join(SRC, String(n));
    const files = fs.readdirSync(dir);
    const art = files.find(isDesignArt);
    const front = files.find((f) => f.startsWith('comfort-colors-hoodie'));
    const back = files.find((f) => f === 'Back.png');
    if (!art || !front) {
      console.log(`  skip ${n}: missing art/front`);
      continue;
    }

    const slug = slugFor(n);
    const title = TITLES[n] || `Diesel Dolls Hoodie #${n}`;

    // --- images (front mockup first: it is what shoppers see) ---
    const frontWebp = `/products/${slug}-front.webp`;
    const artWebp = `/products/${slug}-art.webp`;
    const backWebp = `/products/${slug}-back.webp`;
    await optimise(path.join(dir, front), path.join(process.cwd(), 'public', `${frontWebp}`), 1600);
    await optimise(path.join(dir, art), path.join(process.cwd(), 'public', `${artWebp}`), 1400);
    const images = [{ url: frontWebp, alt: title, sortOrder: 0 }, { url: artWebp, alt: `${title} — print artwork`, sortOrder: 1 }];
    if (back) {
      await optimise(path.join(dir, back), path.join(process.cwd(), 'public', `${backWebp}`), 1400);
      images.push({ url: backWebp, alt: `${title} — back print`, sortOrder: 2 });
    }

    // idempotent: replace by slug
    const existing = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (existing) await prisma.product.delete({ where: { id: existing.id } });

    await prisma.product.create({
      data: {
        vendorId: vendor.id,
        categoryId: category.id,
        slug,
        title,
        description: descriptionFor(title),
        fabric: 'Heavyweight 320gsm cotton fleece, unisex fit',
        brandLabel: 'Diesel Dolls',
        basePricePaisa: PRICE,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        sizesCsv: SIZES.join(','),
        colorsCsv: 'Black',
        images: { create: images },
        variants: {
          create: SIZES.map((size) => ({
            size,
            color: 'Black',
            sku: `${slug}-${size}-BLK`.toUpperCase(),
            priceDeltaPaisa: 0,
            stock: 100,
            active: true,
          })),
        },
      },
    });
    created++;
    console.log(`  ✓ ${title}  (${images.length} images)`);
  }
  console.log(`\nImported ${created} hoodie products under ${vendor.storeName}.`);
  await prisma.$disconnect();
})().catch((e) => {
  console.error('IMPORT FAILED', e);
  process.exit(1);
});