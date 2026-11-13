'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/overlay';

/** Private document viewer — bytes are streamed auth-only from /api/admin/documents/[id]. */
export function DocViewer({ kind, id, fileName, mime }: { kind: 'vendor' | 'payment' | 'return'; id: string; fileName: string; mime: string }) {
  const [open, setOpen] = useState(false);
  const src = `/api/admin/documents/${id}?kind=${kind}`;
  const isImage = mime.startsWith('image/');
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex items-center gap-2 rounded-none hairline bg-black px-3 py-2 text-left text-xs text-white/60 transition-colors hover:border-white/40 hover:text-white"
      >
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded bg-black text-[10px] uppercase text-white/40">{isImage ? 'img' : mime.split('/')[1]?.slice(0, 4) ?? 'doc'}</span>
        <span className="max-w-40 truncate">{fileName}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={fileName} wide>
        {isImage ? (
          <img src={src} alt={fileName} className="mx-auto max-h-[65vh] rounded-none hairline" />
        ) : (
          <p className="text-sm text-white/60">
            Preview not supported for this file type.{' '}
            <a href={src} target="_blank" rel="noreferrer" className="text-white underline">
              Open in new tab
            </a>
          </p>
        )}
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Close
          </Button>
        </div>
      </Modal>
    </>
  );
}
