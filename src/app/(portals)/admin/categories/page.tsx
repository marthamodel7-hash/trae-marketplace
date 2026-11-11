import { requireAdminPage } from '@/lib/rbac';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/layout/portal-shell';
import { CategoryTree, type CategoryNode } from '../_components/category-tree';

export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  await requireAdminPage();

  const cats = await prisma.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], include: { _count: { select: { products: true } } } });

  type Flat = (typeof cats)[number];
  const nodes = new Map<string, CategoryNode>();
  for (const c of cats) {
    nodes.set(c.id, { id: c.id, name: c.name, slug: c.slug, parentId: c.parentId, sortOrder: c.sortOrder, active: c.active, productCount: c._count.products, children: [] });
  }
  const roots: CategoryNode[] = [];
  for (const c of cats) {
    const node = nodes.get(c.id)!;
    if (c.parentId && nodes.has(c.parentId)) nodes.get(c.parentId)!.children.push(node);
    else roots.push(node);
  }

  const flat: CategoryNode[] = cats.map((c: Flat) => ({ id: c.id, name: c.name, slug: c.slug, parentId: c.parentId, sortOrder: c.sortOrder, active: c.active, productCount: c._count.products, children: [] }));

  return (
    <div>
      <PageHeader title="Categories" body="Storefront taxonomy. Slugs auto-generate from names and stay unique; cycles are refused. Categories with products cannot be deleted." />
      <CategoryTree tree={roots} flat={flat} />
    </div>
  );
}
