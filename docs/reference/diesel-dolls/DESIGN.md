# DESIGN.md — Diesel Dolls dark-industrial theme

Owner-authorized replication of https://diesel-dolls-portal-vcn3.webura.dev/ (same site, rebuilt on our Next.js/Prisma stack). Reference source is prettified in `docs/reference/diesel-dolls/pretty-src.js` (~32k lines; line refs below) and its compiled Tailwind in `docs/reference/diesel-dolls/index.css`. Reference images are already mirrored into `public/` (hero.jpg, about.jpg, preset-1..13.jpg, h-*.jpg, hoodie-*.jpg/png, p-*.png).

## Theme tokens

- **Palette**: pure black `bg-black`, white text `text-white`. Accent = white. Borders `border-white/5`, `border-white/10`, `border-white/20`. Text scales: `text-white/60`, `text-white/50`, `text-white/20`.
- **Radius**: sharp. Cards/forms keep `rounded-md`/`rounded-none`; **buttons and pills are square** (`rounded-none`) in the dark industrial pages.
- **Fonts**: display = "Archivo Black" (utility `font-display`), body = "Inter" (default sans). Load via `next/font/google` with CSS variables `--font-display` / `--font-sans`; map `font-display` utility in Tailwind v4 via `@theme`.
- **Shadows**: card `0 10px 40px rgb(0 0 0 / .45)` (class `brand-shadow-card` in reference CSS).
- **Selection**: `selection:bg-white selection:text-black`.

## Page shell

```
flex min-h-screen flex-col bg-black text-white selection:bg-white selection:text-black
+ Header (sticky) + <main className="flex-1"> + Footer
```
Container: `mx-auto max-w-7xl px-6 lg:px-8`.

## Header (pretty-src.js ~27902-28069)

- Bar: `sticky top-0 z-50 border-b border-white/10 bg-black/80 backdrop-blur-md`; inner `h-20 max-w-7xl px-6 lg:px-8 flex justify-between` (logo / nav / actions).
- Logo: white 10×10 box with Phosphor **steering-wheel** icon (`fill="currentColor"` black) + wordmark block: `DIESEL DOLLS` `font-display text-xl tracking-tighter` over `FULFILLMENT` `text-xs font-bold tracking-[0.2em] text-white/50`.
- Desktop nav links (role-based): `text-xs font-bold uppercase tracking-widest`, idle `text-white/60`, hover/active `text-white`, underline offset on active.
  - customer: Home `/`, Shop All `/shop`, Collections `/collections`, Tracking `/tracking`
  - vendor: Dashboard `/vendor`, Orders `/vendor/orders`, Products `/vendor/products`
  - admin: Dashboard `/admin`, Orders `/admin/orders`, Vendors `/admin/vendors`, Reports `/admin/reports`
- Actions: notification dot, cart link with white count badge, mobile hamburger (framer-motion dropdown `bg-black/95 border-b border-white/10`).

## Footer (pretty-src.js ~28130-28329)

- Brand block: 8×8 white box "D" `font-display text-lg` + "Diesel Dolls" `font-display uppercase`; tagline "Premium apparel for those who live life on the edge. Built to ride, born to haul."; 4 social icons `text-white/60 hover:text-white`.
- Columns: **Shop** (All Products, New Arrivals, Best Sellers, Gift Cards), **Support** (Order Status, Shipping & Returns, Contact Us, FAQ), **Join The Crew** ("Get early access to drops and exclusive content." + email input `border-white/10 bg-white/5` + white "Join" button).
- Bottom bar: `© 2024 Diesel Dolls. All rights reserved.` + Privacy Policy / Terms of Service / Accessibility — `text-xs font-bold uppercase tracking-widest text-white/20`, `border-t border-white/5`.

## Hero (pretty-src.js ~28467-28537)

- `relative h-[90dvh] overflow-hidden`; `<img src="/hero.jpg">` `grayscale-[0.1] brightness-[0.5] object-cover`; gradient overlay `bg-gradient-to-t from-black via-black/20 to-transparent`.
- Content bottom-left `pb-24 md:pb-32 max-w-4xl`:
  - eyebrow "Built To Ride • Born To Haul" `text-xs font-bold uppercase tracking-[0.4em] text-white/60`
  - H1 "Fueling<br/>The Force" `font-display text-5xl md:text-8xl lg:text-9xl leading-[0.85] tracking-tighter uppercase`
  - paragraph "Premium industrial apparel for the high-octane lifestyle. Built for the road, engineered for strength, and born for the long haul."
  - buttons `h-14 rounded-none px-10 text-xs font-bold uppercase tracking-widest`: default "Shop The Collection" + ArrowRight; outline `border-white/20 hover:bg-white hover:text-black` "Our Story".
- Bottom hairline `h-1 bg-gradient-to-r from-transparent via-white/20 to-transparent`.

## Product card (pretty-src.js ~28538-28621)

`group border border-white/5 bg-white/[0.02] p-4 hover:bg-white/[0.05]`
- image `aspect-square object-cover duration-700 group-hover:scale-110`
- hover overlay `bg-black/40` with two white square icon buttons (view → product page, add to cart)
- "Low Stock" badge (stock < 10) top-left, white bg, black text
- category `text-xs font-bold uppercase tracking-widest text-white/60`
- name `font-display text-lg tracking-tight`
- price `$XX.XX` (USD)
- "Add To Cart" `text-xs uppercase tracking-widest`.

## Buttons / inputs (dark pages)

- Buttons: `h-10 rounded-none` white-on-black default variant; outline `border-white/20 hover:bg-white hover:text-black`.
- Inputs on dark forms: `rounded-none bg-black border-white/20 h-12`; labels `text-xs uppercase tracking-widest font-bold text-white/60`; errors `text-red-500` uppercase.

## Data mapping (our stack keeps working)

- Our routes/pages stay: `/`, `/products`, `/products/[slug]`, `/collections`, `/cart`, `/checkout`, `/tracking`, `/orders`, `/auth/*`, `/vendor/*`, `/admin/*`.
- All data comes from our real API/Prisma (reference catalog is client-side demo data — ignore its store `fn`, catalog `prod-new-*`, and zustand persist logic).
- Product image URLs: reference card uses full-bleed single image; map our `ProductImage.url`/`/products/*.svg` to `aspect-square object-cover` slot. Seeded Diesel Dolls products now use the mirrored `/h-*.jpg`, `/hoodie-*.jpg/png` images.

## Scope of restyle

Customer storefront first: home (hero + sections), shop/catalog grid, product detail, collections, cart, checkout, order tracking, auth pages. Vendor + admin dashboards restyled later in the same dark language (cards `border-white/10 bg-white/[0.02]`, tables, white square buttons).
