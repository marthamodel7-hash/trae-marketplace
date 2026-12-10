import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowRight, ShieldCheck, Store, Truck, Undo2 } from 'lucide-react';
import { prisma } from '@/lib/db';
import { Button } from '@/components/ui/primitives';
import { ProductCard, ProductCardSkeleton } from '@/components/storefront/product-card';
import { PRODUCT_CARD_SELECT, PUBLIC_PRODUCT_WHERE, toCard } from '@/lib/services/catalog';

/* ---------- home queries ---------- */

async function featuredGear() {
  const rows = await prisma.product.findMany({
    where: PUBLIC_PRODUCT_WHERE,
    select: PRODUCT_CARD_SELECT,
    orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    take: 3,
  });
  return rows.map(toCard);
}

/* ---------- hero ---------- */

// min-h rather than h: in phone landscape the hero is short, so the copy and
// CTAs must be able to grow the section instead of being clipped.
function Hero() {
  return (
    <section data-testid="hero" className="relative min-h-[90dvh] w-full overflow-hidden bg-black">
      {/* Brand art from the Diesel Dolls reference theme — full bleed, dimmed, carbon texture on top. */}
      <div className="absolute inset-0 z-0">
        <picture>
          <source srcSet="/brand-art.webp" type="image/webp" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand-art.png"
            alt="Diesel Dolls brand art"
            className="h-full w-full object-cover object-center opacity-60"
          />
        </picture>
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
        <div className="absolute inset-0 bg-black/20" />
      </div>
      <div className="pointer-events-none absolute inset-0 z-0 mix-blend-overlay opacity-30">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/carbon-fibre.png" alt="" className="absolute inset-0 h-full w-full" />
      </div>
      {/* min-h (not h-full): the parent section is min-h so it can grow in phone
          landscape. h-full against a min-h parent collapses to content height,
          which leaves justify-end with no free space and pins the copy to the top. */}
      <div className="relative z-10 mx-auto flex min-h-[90dvh] w-full max-w-7xl flex-col justify-end px-6 pb-24 md:px-8 md:pb-32">
        <div className="max-w-4xl">
          <h1 className="mb-8 font-display text-5xl uppercase leading-[0.85] tracking-tighter text-white md:text-8xl lg:text-9xl">
            Fueling
            <br />
            <span className="text-signal">The Force</span>
          </h1>
          <p className="mb-10 max-w-xl font-sans text-lg tracking-tight text-white/80 md:text-xl text-pretty">
            Built to ride, born to&nbsp;haul. Premium industrial apparel for the high-octane lifestyle — engineered for strength,
            shipped anywhere in the USA.
          </p>
          <div className="flex flex-wrap gap-4">
            <Link href="/shop" data-testid="hero-shop-cta">
              <Button size="lg" className="h-14 rounded-none px-10 text-xs font-bold uppercase tracking-widest">
                Shop The Collection <ArrowRight className="ml-2 size-4" />
              </Button>
            </Link>
            <Link href="#our-identity">
              <Button
                size="lg"
                variant="secondary"
                className="h-14 rounded-none border-signal/40 bg-transparent px-10 text-xs font-bold uppercase tracking-widest text-white hover:bg-signal hover:text-white"
              >
                Our Story
              </Button>
            </Link>
          </div>
        </div>
      </div>
      <div className="absolute bottom-0 left-0 h-1 w-full bg-gradient-to-r from-transparent via-signal/25 to-transparent" />
    </section>
  );
}

/* ---------- featured gear ---------- */

async function FeaturedSection() {
  const products = await featuredGear();
  return (
    <section data-testid="featured" className="w-full bg-zinc-950 py-16 md:py-24 lg:py-32">
      <div className="mx-auto w-full max-w-7xl px-6 md:px-8">
        <div className="mb-16 flex flex-col items-center gap-4 text-center">
          <h2 className="font-display text-4xl uppercase tracking-tighter md:text-6xl">Featured Gear</h2>
          <div className="h-1 w-12 bg-signal" />
        </div>
        {products.length === 0 ? (
          <div className="border border-signal/15 bg-white/[0.01] py-20 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-white/60">Awaiting New Gear Drops</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
        <div className="mt-16 flex justify-center">
          <Link href="/shop">
            <Button
              variant="secondary"
              className="h-14 rounded-none border-signal/40 px-12 font-bold uppercase tracking-widest text-white hover:bg-signal hover:text-white"
            >
              View All Merchandise <ArrowRight className="ml-2 size-4" />
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- about split ---------- */

function AboutSection() {
  return (
    <section id="our-identity" className="grid min-h-[70dvh] lg:grid-cols-2">
      <div className="group relative overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/about.jpg"
          alt="Diesel Dolls lifestyle"
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover grayscale transition-transform duration-1000 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-black/60 transition-colors group-hover:bg-black/40" />
      </div>
      <div className="flex flex-col justify-center border-y border-signal/20 bg-black p-12 lg:border-y-0 lg:border-l lg:p-24">
        <h2 className="mb-8 font-display text-4xl uppercase leading-[0.9] tracking-tighter md:text-6xl">
          Built To Ride
          <br />
          Born To Haul
        </h2>
        <p className="mb-10 max-w-lg text-lg leading-relaxed text-white/60">
          Diesel Dolls isn&apos;t just a brand—it&apos;s a statement of power. We engineer premium merchandise for the women
          who keep the world moving. From the open road to the driver&apos;s seat, our gear is built for the long haul.
        </p>
        <Link href="/shop" className="w-fit">
          <Button
            variant="secondary"
            className="h-12 rounded-none border-signal/40 px-10 font-bold uppercase tracking-widest text-white hover:bg-signal hover:text-white"
          >
            Learn More
          </Button>
        </Link>
      </div>
    </section>
  );
}

/* ---------- features strip ---------- */

const FEATURES = [
  {
    Icon: Store,
    title: 'Multi-Vendor',
    body: 'Sourced from the best specialized apparel vendors across the United States.',
  },
  {
    Icon: ShieldCheck,
    title: 'Verified Quality',
    body: 'Every piece is inspected for strength and durability before it ships.',
  },
  {
    Icon: Truck,
    title: 'Direct Ship',
    body: 'Free US shipping on orders over $150 — delivered to your doorstep in 5–7 business days.',
  },
  {
    Icon: Undo2,
    title: '30-Day Returns',
    body: 'Rugged 30-day return policy. If it doesn’t hold up, send it back.',
  },
];

function FeaturesSection() {
  return (
    <section className="w-full border-t border-signal/20 py-16 md:py-24 lg:py-32">
      <div className="mx-auto w-full max-w-7xl px-6 md:px-8">
        <div className="grid gap-12 md:grid-cols-4">
          {FEATURES.map(({ Icon, title, body }) => (
            <div key={title} className="space-y-4">
              <Icon className="size-10 text-white/60" />
              <h3 className="font-display text-xl uppercase tracking-tight">{title}</h3>
              <p className="text-sm text-white/60">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <Suspense
        fallback={
          <section data-testid="featured" className="w-full bg-zinc-950 py-16 md:py-24 lg:py-32">
            <div className="mx-auto w-full max-w-7xl px-6 md:px-8">
              <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <ProductCardSkeleton key={i} />
                ))}
              </div>
            </div>
          </section>
        }
      >
        <FeaturedSection />
      </Suspense>
      <AboutSection />
      <FeaturesSection />
    </>
  );
}
