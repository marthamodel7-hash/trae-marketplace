import Link from 'next/link';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getSetting } from '@/lib/settings';
import { ROLE, SETTINGS_KEYS } from '@/lib/enums';
import { NewsletterForm } from '@/app/(store)/_components/newsletter-form';

/** Vendor applications live in the separate vendor portal (trae-vendor). */
const VENDOR_APPLY_URL = `${process.env.NEXT_PUBLIC_VENDOR_URL ?? 'http://localhost:3102'}/vendor/application`;

async function footerCategories() {
  return prisma.category.findMany({
    where: { parentId: null, active: true },
    orderBy: { sortOrder: 'asc' },
    take: 6,
    select: { name: true, slug: true },
  });
}

async function platformName() {
  return getSetting<string>(SETTINGS_KEYS.PLATFORM_NAME);
}

const socials = ['Instagram', 'X', 'YouTube', 'TikTok'];

export async function StorefrontFooter() {
  const [cats, name, user] = await Promise.all([footerCategories(), platformName(), getCurrentUser()]);
  const isStaff = user?.role === ROLE.ADMIN || user?.role === ROLE.SUPER_ADMIN;
  return (
    <footer className="border-t border-white/10 bg-black pt-20 pb-12">
      <div className="mx-auto w-full max-w-7xl px-6 md:px-8">
        <div className="mb-20 grid gap-12 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand */}
          <div className="space-y-6">
            <div className="flex items-center gap-2">
              <div className="flex size-8 items-center justify-center bg-signal text-white">
                <span className="font-display text-lg">D</span>
              </div>
              <span className="font-display text-xl uppercase tracking-tighter">Diesel Dolls</span>
            </div>
            <p className="max-w-xs text-sm leading-relaxed text-white/60">
              Premium apparel for those who live life on the edge. Built to ride, born to haul. Ships nationwide across the USA.
            </p>
            <div className="flex gap-4">
              {socials.map((label) => (
                <span key={label} aria-label={label} className="cursor-pointer text-xs font-bold uppercase tracking-widest text-white/60 transition-colors hover:text-white">
                  {label}
                </span>
              ))}
            </div>
          </div>

          {/* Shop */}
          <div className="space-y-6">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-white">Shop</h4>
            <ul className="space-y-3 text-sm text-white/60">
              <li className="cursor-pointer transition-colors hover:text-white">
                <Link href="/shop">All Products</Link>
              </li>
              <li className="cursor-pointer transition-colors hover:text-white">
                <Link href="/shop?sort=new">New Arrivals</Link>
              </li>
              <li className="cursor-pointer transition-colors hover:text-white">
                <Link href="/shop?sort=popular">Best Sellers</Link>
              </li>
              <li className="cursor-pointer transition-colors hover:text-white">
                <Link href="/categories">Collections</Link>
              </li>
              {cats.slice(0, 2).map((c) => (
                <li key={c.slug} className="cursor-pointer transition-colors hover:text-white">
                  <Link href={`/categories/${c.slug}`}>{c.name}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Support */}
          <div className="space-y-6">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-white">Support</h4>
            <ul className="space-y-3 text-sm text-white/60">
              <li className="cursor-pointer transition-colors hover:text-white">
                <Link href="/account/track">Order Status</Link>
              </li>
              <li className="cursor-pointer transition-colors hover:text-white">
                <Link href="/account/returns">Shipping &amp; Returns</Link>
              </li>
              <li className="cursor-pointer transition-colors hover:text-white">
                <Link href="/cart">Cart</Link>
              </li>
              <li className="cursor-pointer transition-colors hover:text-white">
                <Link href="/account/wishlist">Wishlist</Link>
              </li>
              {!isStaff && (
                <li className="cursor-pointer transition-colors hover:text-white">
                  <a href={VENDOR_APPLY_URL}>Sell on Diesel Dolls</a>
                </li>
              )}
            </ul>
          </div>

          {/* Newsletter */}
          <div className="space-y-6">
            <h4 className="text-xs font-bold uppercase tracking-[0.2em] text-white">Join The Crew</h4>
            <p className="text-sm text-white/60">Get early access to drops and exclusive content.</p>
            <NewsletterForm />
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-6 border-t border-white/5 pt-12 text-xs font-bold uppercase tracking-widest text-white/20 md:flex-row">
          <p>© {new Date().getFullYear()} {name || 'Diesel Dolls'}. All rights reserved.</p>
          <p>Free US shipping over $150 · 5–7 business days · 30-day returns</p>
          <div className="flex gap-8">
            <span className="cursor-pointer hover:text-white/60">Privacy Policy</span>
            <span className="cursor-pointer hover:text-white/60">Terms of Service</span>
            <span className="cursor-pointer hover:text-white/60">Accessibility</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
