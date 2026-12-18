# Deploying the storefront to Hostinger (Node.js hosting)

The marketplace is a Next.js 16 app (SSR + API routes + Prisma/PostgreSQL), so it needs
Hostinger's **Node.js hosting** (Web/Cloud hosting plan, or a VPS). Static/shared hosting
without Node.js support will not run it.

## What stays external

| Concern | Where it lives |
|---|---|
| Database | Keep the existing **Neon PostgreSQL**. Set `DATABASE_URL` to the production connection string. (Hostinger Web/Cloud plans only offer MySQL, so do not switch databases.) |
| Uploads | Vercel Blob is a Vercel feature, but the app can still write to it from Hostinger using **static read-write tokens** (`BLOB_*_READ_WRITE_TOKEN`). Without tokens it falls back to the local filesystem, which works on Hostinger's persistent disk but is not shared if you ever run more than one instance. |
| Admin / vendor portals | Stay on Vercel (`trae-admin`, `trae-vendor`). |

## Environment variables (set in Hostinger's deploy settings)

```
DATABASE_URL=postgresql://...            # Neon production connection string
SESSION_SECRET=<openssl rand -hex 32>
DATA_ENCRYPTION_KEY=<openssl rand -hex 32>   # WARNING: must match the key already used to encrypt CNIC/IBAN data
APP_URL=https://<your-domain>

NEXT_PUBLIC_ADMIN_URL=https://trae-admin.vercel.app
NEXT_PUBLIC_VENDOR_URL=https://trae-vendor.vercel.app

# Optional but recommended so uploads keep working:
BLOB_PUBLIC_STORE_ID=<public store id>
BLOB_PUBLIC_READ_WRITE_TOKEN=<public rw token>
BLOB_PRIVATE_STORE_ID=<private store id>
BLOB_PRIVATE_READ_WRITE_TOKEN=<private rw token>
```

Notes
- `DATA_ENCRYPTION_KEY` must be the **same key production already used**; changing it makes
  stored CNIC/IBAN values unreadable.
- Sessions are cookies per host. Storefront on Hostinger + portals on Vercel = different
  domains, so logins are not shared between them unless everything sits under one
  registrable domain with `SESSION_COOKIE_DOMAIN` set.

## Deploy steps (hPanel)

1. Push this repo to GitHub (done: `marthamodel7-hash/trae-marketplace`, branch `master`).
2. Hostinger dashboard -> **Websites** -> **Import site** -> **Deploy from Git**.
3. Pick the domain (or a temporary one), connect GitHub, select the repo and the
   `master` branch.
4. Build settings:
   - Framework: Next.js
   - Node version: **22** (Next 16 requires >= 20.9)
   - Build command: `npm run build`
   - Start command: `npm start`
5. Add every environment variable above.
6. Deploy, then point the domain at the app and test before removing the Vercel copy.

If the Next.js 16 build fails with Turbopack errors, follow Hostinger's guide:
https://www.hostinger.com/support/how-to-fix-next-js-16-turbopack-build-errors-on-hostinger/

## Post-deploy checklist

- [ ] `/` loads and product images render
- [ ] `/products` lists the catalogue (DB reachable)
- [ ] Login works and the session survives navigation
- [ ] Cart -> checkout flow works
- [ ] Image upload (vendor portal) writes to Blob or disk
- [ ] `/admin` and `/vendor` redirect to the Vercel portals
