import Link from 'next/link';
import { prisma } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getSetting } from '@/lib/settings';
import { ROLE, SETTINGS_KEYS } from '@/lib/enums';
import { NewsletterForm } from '@/app/(store)/_components/newsletter-form';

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

export async function StorefrontFooter() {
  const [cats, name, user] = await Promise.all([footerCategories(), platformName(), getCurrentUser()]);
  const isStaff = user?.role === ROLE.ADMIN || user?.role === ROLE.SUPER_ADMIN;
  return (
    <footer className="mt-24 border-t border-hairline bg-ink-900/40">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-1">
          <p className="font-display text-lg font-semibold tracking-tight">{name || 'Diesel Dolls'}</p>
          <p className="mt-3 max-w-xs text-[13px] leading-relaxed text-muted">
            A multi-vendor marketplace for American streetwear — oversized tees, hoodies, cargo and independent labels. Prices in USD,
            shipped nationwide.
          </p>
        </div>

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-faint">Shop</p>
          <ul className="mt-4 space-y-2.5 text-[13px] text-muted">
            <li>
              <Link href="/shop" className="hover:text-paper">
                All products
              </Link>
            </li>
            <li>
              <Link href="/shop?sort=new" className="hover:text-paper">
                New arrivals
              </Link>
            </li>
            <li>
              <Link href="/shop?sort=popular" className="hover:text-paper">
                Best sellers
              </Link>
            </li>
            <li>
              <Link href="/categories" className="hover:text-paper">
                Categories
              </Link>
            </li>
            {cats.slice(0, 3).map((c) => (
              <li key={c.slug}>
                <Link href={`/categories/${c.slug}`} className="hover:text-paper">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-faint">Help</p>
          <ul className="mt-4 space-y-2.5 text-[13px] text-muted">
            <li>
              <Link href="/account/track" className="hover:text-paper">
                Track your order
              </Link>
            </li>
            <li>
              <Link href="/account/returns" className="hover:text-paper">
                Returns &amp; refunds
              </Link>
            </li>
            <li>
              <Link href="/cart" className="hover:text-paper">
                Cart
              </Link>
            </li>
            <li>
              <Link href="/account/wishlist" className="hover:text-paper">
                Wishlist
              </Link>
            </li>
            {!isStaff && (
              <li>
                <Link href="/vendor/application" className="hover:text-paper">
                  Sell on Diesel Dolls — vendor application
                </Link>
              </li>
            )}
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-faint">Stay in the loop</p>
          <p className="mb-4 mt-4 text-[13px] text-muted">New drops and vendor stories, straight to your inbox.</p>
          <NewsletterForm />
        </div>
      </div>
      <div className="border-t border-hairline">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-[11px] text-faint sm:px-6">
          <p>© {new Date().getFullYear()} {name || 'Diesel Dolls'} Marketplace</p>
          <p>Payments: Cash on Delivery · Bank transfer · Cards (sandbox)</p>
        </div>
      </div>
    </footer>
  );
}
