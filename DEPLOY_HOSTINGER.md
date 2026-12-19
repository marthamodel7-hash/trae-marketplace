# Deployment status (Hostinger production)

| App | URL | Platform |
|---|---|---|
| Storefront (`trae-marketplace`) | https://dieseldolls.store | Hostinger Node.js web app |
| Vendor portal (`trae-vendor`) | https://nice-blanchedalmond-squid-65.hostingersite.com | Hostinger Node.js web app |
| Admin portal (`trae-admin`) | https://trae-admin.vercel.app | Vercel |

- Domain `dieseldolls.store` (GoDaddy) → A record `212.1.209.76`; Lifetime SSL active on Hostinger.
- All three apps share the same Neon PostgreSQL database (`DATABASE_URL`).
- Hostinger deployments are file-upload based (`tar.gz` archive), redeployed from hPanel → site → Deployments → settings. GitHub auto-deploy is disabled for this hPanel login (collaborator access).
- Hostinger builds require the Turbopack worker-threads fix in `next.config.ts`
  (`experimental.turbopackPluginRuntimeStrategy: "workerThreads"`) because the build servers
  block Turbopack's helper process port.
- The heavy media in `public/` (75 MB) exceeds the file-upload limit, so missing media paths
  are rewritten to the Vercel deployment (`next.config.ts` rewrites). Real files win when present.

## Environment notes

- `SESSION_SECRET` / `DATA_ENCRYPTION_KEY` on the Hostinger apps were generated fresh for the
  test deployment. Before real production use, set them to the values the production data was
  encrypted with (`DATA_ENCRYPTION_KEY` must match, or stored CNIC/IBAN values cannot be read).
- Hostinger Web/Cloud plans offer MySQL only, so the PostgreSQL database stays on Neon.
