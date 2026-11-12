import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const BASE = process.env.SMOKE_BASE ?? 'http://localhost:3100';
const prisma = new PrismaClient();

async function login(email: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'Password123!' }),
  });
  if (!res.ok) throw new Error(`login ${email} -> ${res.status} ${await res.text()}`);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

const failures: string[] = [];
async function hit(label: string, path: string, cookie?: string) {
  const res = await fetch(`${BASE}${path}`, { headers: cookie ? { cookie } : {}, redirect: 'manual' });
  const body = res.status === 200 ? await res.text() : '';
  const broken = /Application error|Internal Server Error|"digest":"/i.test(body);
  const redirected = /NEXT_REDIRECT;[a-z]+;([^;]+);/.exec(body)?.[1];
  const loc = res.headers.get('location') ?? redirected;
  const expectedRedirect = path === '/admin' && loc === '/admin/dashboard';
  const okStatus = (res.status === 200 && !broken && !redirected) || expectedRedirect;
  const mark = okStatus ? 'OK ' : 'ERR';
  console.log(`${mark} [${label}] ${res.status} ${path}${loc ? ` -> ${loc}` : ''}${broken ? ' (error markup)' : ''}`);
  if (!okStatus) failures.push(`[${label}] ${res.status} ${path}${loc ? ` -> ${loc}` : ''}`);
}

async function main() {
  const product = await prisma.product.findFirstOrThrow({ where: { status: 'PUBLISHED' } });
  const category = await prisma.category.findFirstOrThrow();
  const vendor1 = await prisma.vendorProfile.findFirstOrThrow({ where: { user: { email: 'vendor1@concretestitch.pk' } } });
  const anyVendor = await prisma.vendorProfile.findFirstOrThrow({ where: { status: 'APPROVED' } });
  const application = await prisma.vendorApplication.findFirst({ where: { status: { in: ['PENDING', 'RESUBMITTED'] } } });
  const sara = await prisma.user.findUniqueOrThrow({ where: { email: 'sara@example.com' } });
  const saraOrder = await prisma.order.findFirst({ where: { userId: sara.id } });
  const anyOrder = await prisma.order.findFirstOrThrow();
  const v1Order = await prisma.vendorOrder.findFirst({ where: { vendorId: vendor1.id } });
  const v1Product = await prisma.product.findFirst({ where: { vendorId: vendor1.id } });
  const customer = await prisma.user.findFirstOrThrow({ where: { role: 'CUSTOMER' } });

  const guest = [
    '/', '/shop', '/categories', `/categories/${category.slug}`, `/product/${product.slug}`, `/store/${anyVendor.slug}`,
    '/cart', '/auth/login', '/auth/register', '/auth/forgot', '/vendor/application',
  ];
  for (const p of guest) await hit('guest', p);

  const cust = await login('sara@example.com');
  const custPages = ['/account', '/account/addresses', '/account/orders', '/account/returns', '/account/track', '/account/wishlist', '/checkout'];
  if (saraOrder) custPages.push(`/account/orders/${saraOrder.id}`, `/checkout/${saraOrder.orderNo}`);
  for (const p of custPages) await hit('customer', p, cust);

  const ven = await login('vendor1@concretestitch.pk');
  const venPages = ['/vendor', '/vendor/dashboard', '/vendor/orders', '/vendor/inventory', '/vendor/products', '/vendor/products/new',
    '/vendor/finance', '/vendor/payouts', '/vendor/store-settings', '/vendor/profile', '/vendor/support', '/vendor/application'];
  if (v1Order) venPages.push(`/vendor/orders/${v1Order.id}`);
  if (v1Product) venPages.push(`/vendor/products/${v1Product.id}`);
  for (const p of venPages) await hit('vendor', p, ven);

  const adm = await login('admin@trae.pk');
  const admPages = ['/admin', '/admin/dashboard', '/admin/vendors', `/admin/vendors/${anyVendor.id}`, '/admin/vendors/applications',
    '/admin/products', '/admin/products/review', '/admin/orders', `/admin/orders/${anyOrder.id}`, '/admin/payments', '/admin/payouts',
    '/admin/finance', '/admin/commissions', '/admin/cod-reconciliation', '/admin/refunds', '/admin/returns', '/admin/shipping',
    '/admin/couriers', '/admin/customers', `/admin/customers/${customer.id}`, '/admin/categories', '/admin/settings',
    '/admin/support', '/admin/audit-logs'];
  if (application) admPages.push(`/admin/vendors/applications/${application.id}`);
  for (const p of admPages) await hit('admin', p, adm);

  // RBAC: guest and customer must be bounced from portals
  for (const [label, cookie] of [['guest', undefined], ['customer', cust]] as const) {
    for (const p of ['/admin/dashboard', '/vendor/dashboard']) {
      const res = await fetch(`${BASE}${p}`, { headers: cookie ? { cookie } : {}, redirect: 'manual' });
      const text = await res.text();
      const blocked = res.status !== 200 || /NEXT_REDIRECT;[a-z]+;\/(auth\/login|account|vendor\/application)/.test(text);
      console.log(`${blocked ? 'OK ' : 'ERR'} [rbac-${label}] ${p} -> ${res.status} ${res.headers.get('location') ?? ''}`);
      if (!blocked) failures.push(`[rbac-${label}] ${p} reachable`);
    }
  }

  console.log(`\n${failures.length === 0 ? 'ALL ROUTES PASS' : `${failures.length} FAILURES:\n${failures.join('\n')}`}`);
  await prisma.$disconnect();
  process.exit(failures.length ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(2);
});
