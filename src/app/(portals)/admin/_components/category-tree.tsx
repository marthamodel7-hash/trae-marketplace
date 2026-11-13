'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input, Select } from '@/components/ui/primitives';
import { Modal, toast } from '@/components/ui/overlay';

export type CategoryNode = { id: string; name: string; slug: string; parentId: string | null; sortOrder: number; active: boolean; productCount: number; children: CategoryNode[] };
type Cat = CategoryNode;

function method<T>(res: Response): Promise<T> {
  return res.json();
}

export function CategoryTree({ tree, flat }: { tree: Cat[]; flat: Cat[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ mode: 'create' | 'edit'; cat?: Cat; defaultParent?: string } | null>(null);

  async function run(fn: () => Promise<Response>) {
    setBusy(true);
    try {
      const res = await fn();
      const data = await method<{ ok?: string; error?: string }>(res);
      if (!res.ok) throw new Error(data.error ?? 'Failed.');
      toast('success', data.ok ?? 'Saved.');
      setEditing(null);
      router.refresh();
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={() => setEditing({ mode: 'create' })} disabled={busy}>
          + Add category
        </Button>
      </div>

      <div className="rounded-card hairline bg-black/70">
        {tree.length === 0 ? (
          <p className="p-6 text-sm text-white/60">No categories yet.</p>
        ) : (
          tree.map((root) => <Node key={root.id} node={root} depth={0} onEdit={setEditing} flat={flat} busy={busy} />)
        )}
      </div>

      {editing && (
        <EditModal
          editing={editing}
          flat={flat}
          busy={busy}
          onClose={() => !busy && setEditing(null)}
          onSave={async (payload) => {
            if (editing.mode === 'create') {
              await run(() => fetch('/api/admin/categories', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }));
            } else if (editing.cat) {
              const catId = editing.cat.id; // narrowing does not survive into the fetch callback
              await run(() => fetch('/api/admin/categories', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: catId, ...payload }) }));
            }
          }}
          onDelete={async (id) => {
            await run(() => fetch(`/api/admin/categories?id=${id}`, { method: 'DELETE' }));
          }}
        />
      )}
    </div>
  );
}

function Node({ node, depth, onEdit, flat, busy }: { node: Cat; depth: number; onEdit: (e: { mode: 'create' | 'edit'; cat?: Cat; defaultParent?: string }) => void; flat: Cat[]; busy: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between border-b border-white/5 px-4 py-2.5" style={{ paddingLeft: `${16 + depth * 22}px` }}>
        <div className="min-w-0">
          <span className="text-sm text-white">{node.name}</span>{' '}
          <span className="font-mono text-xs text-white/40">/{node.slug}</span>
          {!node.active && <span className="ml-2 rounded-none bg-black px-2 py-0.5 text-[10px] uppercase text-white/40">hidden</span>}
          <span className="ml-2 text-xs text-white/40">{node.productCount} products · sort {node.sortOrder}</span>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => onEdit({ mode: 'create', defaultParent: node.id })} disabled={busy}>
            + child
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onEdit({ mode: 'edit', cat: node })} disabled={busy}>
            Edit
          </Button>
        </div>
      </div>
      {node.children.map((c) => (
        <Node key={c.id} node={c} depth={depth + 1} onEdit={onEdit} flat={flat} busy={busy} />
      ))}
    </div>
  );
}

function EditModal({
  editing,
  flat,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  editing: { mode: 'create' | 'edit'; cat?: Cat; defaultParent?: string };
  flat: Cat[];
  busy: boolean;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>) => void;
  onDelete: (id: string) => void;
}) {
  const cat = editing.mode === 'edit' ? editing.cat : undefined;
  const isEdit = Boolean(cat);
  const [name, setName] = useState(cat?.name ?? '');
  const [parentId, setParentId] = useState<string>(cat?.parentId ?? editing.defaultParent ?? '');
  const [sortOrder, setSortOrder] = useState(String(cat?.sortOrder ?? 0));
  const [active, setActive] = useState(cat?.active ?? true);

  const opts = isEdit ? flat.filter((c) => c.id !== cat!.id) : flat;

  return (
    <Modal open onClose={onClose} title={isEdit ? `Edit ${cat!.name}` : 'New category'}>
      <div className="space-y-4">
        <Field label="Name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Hoodies" />
        </Field>
        <Field label="Parent category" hint="Empty = top-level. Cycles are rejected server-side.">
          <Select value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">— none (top level) —</option>
            {opts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Sort order" hint="Lower shows first">
          <Input type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} min={0} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-white">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-[var(--color-signal)]" />
          Active (visible to shoppers)
        </label>
      </div>

      <div className="mt-6 flex items-center justify-between">
        {isEdit ? (
          <Button variant="danger" size="sm" onClick={() => onDelete(cat!.id)} disabled={busy}>
            Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={busy || !name.trim()}
            onClick={() => onSave({ name: name.trim(), parentId: parentId || null, sortOrder: Number(sortOrder) || 0, active, imageUrl: null })}
          >
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}
