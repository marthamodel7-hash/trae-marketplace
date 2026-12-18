/**
 * Imports the 20 "CREATIVES FOR ABDUPL" Diesel Dolls creatives as products.
 * Images already live in public/products/creative-XX.jpg (converted from the zip).
 * Idempotent: products are replaced by slug (dd-creative-XX).
 *
 * Usage (from repo root, with DATABASE_URL set):
 *   node prisma/import-creatives.cjs
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const SIZES = ['S', 'M', 'L', 'XL', '2XL'];

// n: [title, category slug, price in paisa/cents, description]
const ITEMS = {
  1: ['Diesel Dolls Classic Wordmark', 'graphic-tees', 3499, 'Pink chrome Diesel Dolls wordmark with wings, roses and a steer skull, printed on a washed black tee. Good girls, big rigs.'],
  2: ['Same Roads Bolder Babes', 'oversized-tees', 3999, 'Drop-shoulder oversized tee with the Same Roads Bolder Babes graphic: a Diesel Doll leaning on her rig, pink flames and chrome wordmark.'],
  3: ['Night Haul Lightning Rig', 'hoodies', 5999, 'Pullover hoodie, back print: chrome rig under lightning with a Diesel Doll at the wheel, moonlit haul. Long haul, loud layers.'],
  4: ['Pink Streak Rig & Chopper', 'graphic-tees', 3499, 'Pink with a mean streak: rig and chopper in hot pink lightning with the chrome Diesel Dolls wordmark on a washed black tee.'],
  5: ['Cattle Drive Sunset Rig', 'hoodies', 4999, 'Crewneck sweatshirt: sunset rig on a cattle drive with longhorns and the Diesel Dolls badge. Take the long way.'],
  6: ['Run Hot Twin Riders', 'hoodies', 5999, 'Pullover hoodie: twin Diesel Dolls on bikes in front of a lit rig, red flames and chrome wordmark. Run hot.'],
  7: ['Freedom Runs Deep Bike & Flag', 'graphic-tees', 3499, 'Back-print graphic tee: chopper, rider and American flag over a moonlit rig. Freedom runs deep.'],
  8: ['Wear The Wild Eagle Skull', 'hoodies', 5999, 'Pullover hoodie, back print: flaming eagle over a steer skull, dreamcatchers, flag and mountain lake. Wear the wild.'],
  9: ['Stars Stripes & Diesel Flag', 'hoodies', 4999, 'Crewneck sweatshirt: distressed American flag with the chrome Diesel Dolls wordmark chained across it. Stars, stripes and diesel.'],
  10: ['From The Cab To The Crew', 'graphic-tees', 3499, 'Back-print graphic tee: rig and rider at golden hour with the Diesel Dolls badge. From the cab to the crew.'],
  11: ['Pretty Loud Stand Out', 'graphic-tees', 3499, 'Collage tee: the Diesel Dolls lineup with flames, rig and chrome wordmark. Pretty loud, built to stand out.'],
  12: ['Pick Your Fire', 'graphic-tees', 3499, 'Two bold graphics, your call: blue lightning rig tee with a moonlit haul print. Pick your fire.'],
  13: ['Same Attitude Different Fit', 'graphic-tees', 3499, 'The Same Roads Bolder Babes tee with matching Diesel Dolls wordmark hoodie styling. Same attitude, different fit.'],
  14: ['Pink With Horsepower', 'graphic-tees', 3499, 'Pink lightning rig and chopper tee with the winged Diesel Dolls wordmark. Pink with horsepower.'],
  15: ['Layer Up Show Up Loud', 'hoodies', 5999, 'Pullover hoodie: blue lightning rig back print and red twin-rider front print. Layer up, show up loud.'],
  16: ['Make An Entrance', 'hoodies', 4999, 'Crewneck sweatshirt: Diesel Doll and rig graphic with the chrome wordmark tee alongside. Chrome details, Diesel Dolls attitude.'],
  17: ['Three Designs One Loud Statement', 'graphic-tees', 3499, 'Three-graphic tee: blue lightning rig, red twin riders, pink chopper. One loud statement.'],
  18: ['Take Up Space', 'oversized-tees', 3999, 'Oversized drop-shoulder tee: the Diesel Doll and her rig in pink flames with the chrome wordmark. Take up space.'],
  19: ['From Road Days To Off Days', 'hoodies', 4999, 'Sweatshirt and tee set graphic: blue lightning rig sweatshirt with the winged wordmark tee. From road days to off days.'],
  20: ['Your Next Statement Piece', 'hoodies', 5999, 'Pullover hoodie: red twin riders with a matching oversized tee and wordmark crewneck. Tees, hoodies, sweatshirts.'],
};

(async () => {
  let vendor = await prisma.vendorProfile.findUnique({ where: { slug: 'diesel-dolls' } });
  if (!vendor) throw new Error('Vendor "diesel-dolls" not found — run the Diesel Dolls import first');
  if (vendor.status !== 'APPROVED') {
    vendor = await prisma.vendorProfile.update({ where: { id: vendor.id }, data: { status: 'APPROVED', approvedAt: new Date() } });
  }

  const catIds = {};
  for (const slug of new Set(Object.values(ITEMS).map((i) => i[1]))) {
    let cat = await prisma.category.findFirst({ where: { slug } });
    if (!cat) {
      cat = await prisma.category.create({ data: { name: slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), slug } });
      console.log(`created category ${cat.name}`);
    }
    catIds[slug] = cat.id;
  }

  let created = 0;
  for (const [nStr, [title, catSlug, price, description]] of Object.entries(ITEMS)) {
    const n = Number(nStr);
    const slug = `dd-creative-${String(n).padStart(2, '0')}`;
    const imageUrl = `/products/creative-${String(n).padStart(2, '0')}.jpg`;

    const existing = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (existing) await prisma.product.delete({ where: { id: existing.id } });

    await prisma.product.create({
      data: {
        vendorId: vendor.id,
        categoryId: catIds[catSlug],
        slug,
        title,
        description,
        fabric: 'Heavyweight cotton, washed black finish, unisex fit',
        brandLabel: 'Diesel Dolls',
        basePricePaisa: price,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        sizesCsv: SIZES.join(','),
        colorsCsv: 'Black',
        images: { create: [{ url: imageUrl, alt: title, sortOrder: 0 }] },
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
    console.log(`  ✓ ${title} (${catSlug})`);
  }
  console.log(`\nImported ${created} Diesel Dolls creative products.`);
  await prisma.$disconnect();
})().catch((e) => {
  console.error('IMPORT FAILED', e);
  process.exit(1);
});
