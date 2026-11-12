/* Temporary QA smoke test — renders every page under the correct role. Deleted after QA. */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();
const BASE = 'http://localhost:3000';
const PW = 'Password123!';

async function login(email: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PW }),
  });
  if (!res.ok) throw new Error(`login ${email} -> ${res.status} ${await res.text()}`);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const m = setCookie.match(/trae_session=([^;]+)/);
  if (!m) throw new Error(`no session cookie for ${email}: ${setCookie}`);
  return `trae_session=${m[1]}`;
}

// Precise error signals only. "This page could not be found" is embedded in EVERY
// Next.js page as the not-found Suspense fallback, so it is NOT a failure signal.
const ERROR_MARKERS = [
  'Application error: a client-side exception',
  'Unhandled Runtime Error',
  'Internal Server Error',
  'nextjs-portal',
];

async function check(role: string, cookie: string | null, path: string) {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  const t0 = Date.now();
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { headers, redirect: 'manual' });
  } catch (e) {
    return { role, path, status: 'FETCH_FAIL', note: String(e), ms: 0 };
  }
  const ms = Date.now() - t0;
  const status = res.status;
  const loc = res.headers.get('location') ?? '';
  let note = '';
  if (status >= 300 && status < 400) {
    note = `-> ${loc}`;
  } else if (status >= 400) {
    note = 'HTTP ERROR';
  } else {
    const body = await res.text();
    const hit = ERROR_MARKERS.find((m) => body.includes(m));
    if (hit) note = `ERROR MARKER: ${hit}`;
    else if (body.length < 1000) note = `suspiciously small (${body.length}b)`;
    else note = `${body.length}b`;
  }
  return { role, path, status, note, ms };
}

async function main() {
  const admin = await login('admin@trae.pk');
  const vendor = await login('vendor1@concretestitch.pk');
  const customer = await login('sara@example.com');
  const applicant = await login('ayesha@chenillecartel.pk');

  const order = await p.order.findFirst({ select: { id: true, orderNo: true } });
  const vorder = await p.vendorOrder.findFirst({ where: { vendor: { slug: 'concrete-stitch' } }, select: { id: true } });
  const product = await p.product.findFirst({ where: { vendor: { slug: 'concrete-stitch' } }, select: { id: true } });
  const app = await p.vendorApplication.findFirst({ where: { vendor: { slug: 'chenille-cartel' } }, select: { id: true } });
  const vendorProfile = await p.vendorProfile.findFirst({ where: { slug: 'concrete-stitch' }, select: { id: true } });
  const customerUser = await p.user.findFirst({ where: { email: 'sara@example.com' }, select: { id: true } });

  type Entry = [string, string | null, string];
  const entries: Entry[] = [];
  const anon: string[] = ['/', '/shop', '/shop?sort=new', '/shop?sort=popular', '/shop?q=hoodie', '/categories', '/categories/hoodies', '/product/heavyweight-box-tee-bone', '/store/concrete-stitch', '/cart', '/auth/login', '/auth/register', '/auth/forgot', '/account/track'];
  for (const path of anon) entries.push(['anon', null, path]);

  const cust: string[] = ['/account', '/account/orders', `/account/orders/${order?.id}`, '/account/addresses', '/account/wishlist', '/account/returns', '/account/track', '/checkout', '/cart', '/vendor/application', '/vendor'];
  for (const path of cust) entries.push(['customer', customer, path]);

  const vend: string[] = ['/vendor', '/vendor/dashboard', '/vendor/products', '/vendor/products/new', `/vendor/products/${product?.id}`, '/vendor/orders', `/vendor/orders/${vorder?.id}`, '/vendor/inventory', '/vendor/store-settings', '/vendor/profile', '/vendor/support', '/vendor/finance', '/vendor/payouts'];
  for (const path of vend) entries.push(['vendor', vendor, path]);

  entries.push(['applicant', applicant, '/vendor/application']);
  entries.push(['applicant', applicant, '/vendor']);

  const adm: string[] = ['/admin', '/admin/dashboard', '/admin/vendors', `/admin/vendors/${vendorProfile?.id}`, '/admin/vendors/applications', `/admin/vendors/applications/${app?.id}`, '/admin/products', '/admin/products/review', '/admin/orders', `/admin/orders/${order?.id}`, '/admin/customers', `/admin/customers/${customerUser?.id}`, '/admin/payments', '/admin/commissions', '/admin/finance', '/admin/refunds', '/admin/couriers', '/admin/cod-reconciliation', '/admin/shipping', '/admin/categories', '/admin/settings', '/admin/audit-logs', '/admin/payouts', '/admin/returns'];
  for (const path of adm) entries.push(['admin', admin, path]);

  const results = [];
  for (const [role, cookie, path] of entries) {
    results.push(await check(role, cookie, path));
  }

  let problems = 0;
  for (const r of results) {
    const status = typeof r.status === 'number' ? r.status : Number(r.status);
    const isRedirect = status >= 300 && status < 400;
    const bad = r.status === 'FETCH_FAIL' || status >= 400 || r.note.startsWith('ERROR MARKER') || r.note.startsWith('suspiciously');
    if (bad) problems++;
    const flag = bad ? 'FAIL' : isRedirect ? 'REDIR' : 'ok';
    console.log(`${flag.padEnd(6)} ${String(r.status).padEnd(5)} ${r.role.padEnd(10)} ${String(r.ms).padStart(5)}ms  ${r.path}  ${r.note}`);
  }
  console.log(`\nTOTAL: ${results.length} pages, ${problems} hard failures`);
  await p.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });