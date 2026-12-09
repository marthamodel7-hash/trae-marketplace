# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

US women 25–45 buying streetwear. They browse on a phone, often in short sessions, and want to know fabric, fit, shipping and returns before committing. The job: find a piece that fits their identity and order it confidently in under five minutes. Secondary audience: returning buyers who want to see what's new fast.

## Product Purpose

The customer-facing storefront of the TRADƎ multi-vendor marketplace (one of three deployed apps: storefront, admin, vendor portal, all sharing one database). It exists to sell apparel from independent US streetwear vendors under the Diesel Dolls identity. Success means confident ordering — the buyer never has to guess about fit, delivery or returns — and repeat purchases.

## Positioning

Identity-first apparel: "Built to ride, born to haul" for women of strength and grit, backed by verified quality, free US shipping over $150, direct ship in 5–7 days and a 30-day return policy. A neighboring store could copy the products but not the identity plus per-vendor storefronts under one curating brand.

## Operating Context

Mobile-first browsing in short sessions; USD pricing; guest and signed-in checkout; bank-transfer, card and COD paths; order tracking, returns and wishlist in the account area; per-vendor store pages. Deployed on Vercel (`*.vercel.app`, no custom domain yet), Neon Postgres, Vercel Blob for uploads with a 4.5 MB request cap.

## Capabilities and Constraints

- Catalog: categories, products with size/color variants, per-vendor store pages, featured rows on home.
- Cart (guest + user, server-authoritative), checkout, account (orders, returns, wishlist, addresses, tracking).
- Constraints: no email/SMS infrastructure — notifications are in-app only; the production database was reset on 2026-12-09, so the catalog is currently empty; uploads capped below 4.5 MB; three separate deployments with no shared session across hosts.

## Brand Commitments

- Name and voice: Diesel Dolls — "Built to ride, born to haul."
- Personality (confirmed): **premium, exclusive, fashion-forward**. Explicitly *not* Scandinavian minimalism, pastel/cream SaaS, or playful-soft e-commerce, and not punk/industrial excess either.
- Palette: pure black base, brand red `#c1121f` (signal) with deep red `#8b0000` (brand) and `#e6152b` (highlight); white only as text ink on black.
- Type: Archivo Black for display, Archivo/Inter for text, uppercase tracking on display elements.
- Logo: `public/logo.jpg` (wordmark on black). Hero art: `public/brand-art.png` with carbon-fibre texture.
- Binding reference: lowcostautobodysurrey.com/DIESEL-DOLLS (owner-authorized).

## Evidence on Hand

- Brand assets: `public/logo.jpg`, `public/brand-art.png`, `public/carbon-fibre.png`, 10 hoodie photos in `public/products/dd-hoodie-*.jpg`.
- Design system: `src/app/globals.css` tokens, `src/components/ui/*`, `src/components/layout/*`.
- Reference HTML captured from the owner-authorized site.
- Absences future work must not fabricate: no customer reviews or testimonials, no lifestyle photography beyond the reference set, no real order or vendor data (database was reset).

## Product Principles

1. Identity before inventory — voice and imagery carry the sale; product data supports it.
2. Confidence to order — fit, fabric, shipping and returns answers are visible before checkout.
3. Premium restraint — black and red, heavy display type, generous space; never decorative clutter.
4. Works on a phone in one hand — mobile-first, fast, no layout surprises.
5. Accessible by default — AA contrast, keyboard paths and reduced motion; no content gated behind animation.

## Accessibility & Inclusion

WCAG 2.2 Level AA is the target, including `prefers-reduced-motion` alternatives and color-blind-safe status colors.