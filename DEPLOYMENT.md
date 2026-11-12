# Deploying TRADƎ to Vercel

Production target: **Vercel** (Next.js 16) + **Neon Postgres** (Vercel Marketplace) + **two Vercel Blob stores** (one public, one private).

> Windows note: PowerShell blocks the `npm.ps1` / `vercel.ps1` shims, so use `npm.cmd` and `vercel.cmd`.

## 0. Prerequisites

- A Vercel account (personal or team) allowed to create projects and storage.
- The CLI can reach `api.vercel.com`:

```powershell
vercel.cmd login
vercel.cmd whoami
```

If `login` times out while normal websites work, a VPN/proxy is probably routing `api.vercel.com` badly. Disconnect it or switch servers before continuing.

## 1. Create and link the project

```powershell
vercel.cmd project create trae-marketplace
vercel.cmd link --yes --project trae-marketplace
```

`vercel link` writes `.vercel/project.json` (gitignored). Do not commit it.

## 2. Provision Postgres (Neon)

```powershell
vercel.cmd integration discover --category storage
vercel.cmd install neon --name trae-db --environment production --environment preview
```

The integration connects the database to the project and injects the connection variables. If the CLI prompts for a plan or region, complete it in the terminal, or create the database from **Vercel Dashboard → Storage → Create → Neon**.

Verify:

```powershell
vercel.cmd env ls production
```

You should see `DATABASE_URL` (pooled) and usually `DATABASE_URL_UNPOOLED`.

## 3. Create the two Blob stores

The public store holds product images and store logos. The private store holds CNIC/bank documents, payment proofs, and return evidence. A store's access mode is permanent, so never swap the two ids.

```powershell
vercel.cmd storage create trae-public --type blob --access public --json
vercel.cmd storage create trae-private --type blob --access private --json
vercel.cmd storage connect trae-public  --prefix BLOB_PUBLIC_  --auth oidc --yes
vercel.cmd storage connect trae-private --prefix BLOB_PRIVATE_ --auth oidc --yes
```

Verify the generated names:

```powershell
vercel.cmd env ls production
```

Expected:

- `BLOB_PUBLIC_STORE_ID`
- `BLOB_PRIVATE_STORE_ID`

OIDC credentials are injected per deployment, so no long-lived Blob token is required in production.

## 4. Add application secrets

Generate values locally:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"        # DATA_ENCRYPTION_KEY
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"  # SESSION_SECRET
node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))"  # SEED_PASSWORD
```

Add them to Production (repeat for Preview if desired):

```powershell
vercel.cmd env add SESSION_SECRET      --environment production --value "<session-secret>" --sensitive --yes
vercel.cmd env add DATA_ENCRYPTION_KEY --environment production --value "<64-hex-chars>"  --sensitive --yes
vercel.cmd env add APP_URL             --environment production --value "https://<your-domain>" --yes
```

`DATA_ENCRYPTION_KEY` must be exactly 32 bytes as 64 hex characters. Changing it makes existing encrypted CNIC/IBAN values unreadable.

## 5. Push the schema and seed data

`prisma db push` is used instead of migrations in this repo. Use the **unpooled** Neon URL for DDL.

```powershell
vercel.cmd env pull .env.production.local --environment production --yes
```

Then, in PowerShell, read the unpooled URL and push:

```powershell
$line = Select-String -Path .env.production.local -Pattern '^DATABASE_URL_UNPOOLED="?(.*?)"?$'
$env:DATABASE_URL = if ($line) { $line.Matches[0].Groups[1].Value } else { (Select-String -Path .env.production.local -Pattern '^DATABASE_URL="?(.*?)"?$').Matches[0].Groups[1].Value }
npx.cmd prisma db push
```

Seed the demo catalogue. **This truncates every table**, so only run it against a fresh production database:

```powershell
$env:SEED_PASSWORD = "<seed-password>"
npm.cmd run db:seed
npm.cmd run db:seed:orders
```

All seeded accounts share `SEED_PASSWORD`. The default `Password123!` is only for local development and is refused as a safe default for public deployments by the warning in `prisma/seed.ts`.

Delete `.env.production.local` afterwards; it contains production credentials.

## 6. Deploy

```powershell
vercel.cmd deploy --prod --yes
```

The build runs `prisma generate && next build`. First deploy takes a few minutes.

## 7. Smoke test

- `/` loads and product images render from `*.public.blob.vercel-storage.com`.
- Sign in as `admin@trae.pk` with the `SEED_PASSWORD` used above.
- Vendor → Documents: upload a CNIC image; admin → Vendors → view the document (private Blob streaming).
- Checkout → bank transfer → upload payment proof; admin can view it.
- Create a return with photo evidence, then view it as admin.
- Place a COD order end-to-end.

## Notes and limits

- **Upload cap is 4 MB.** Vercel Functions reject request bodies over 4.5 MB, so the app caps every upload below that.
- **Local filesystem fallback is for development only.** On Vercel only `/tmp` is writable and it is ephemeral; without the Blob env vars, uploads will fail or disappear.
- **Private Blob files are not public URLs.** They are streamed by `/api/admin/documents/[id]` after the admin check.
- **Blob store access mode cannot be changed.** If the ids are swapped, private documents become unreadable or public images become inaccessible.
- **Seed accounts are demo data.** Rotate or remove them before handling real users, and replace `prisma db push` with a reviewed migration history.
- **Rollback:** `vercel.cmd rollback` (or redeploy a previous deployment from the dashboard).
