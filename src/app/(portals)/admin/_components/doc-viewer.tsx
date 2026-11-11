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
        className="group flex items-center gap-2 rounded-lg hairline bg-ink-800/60 px-3 py-2 text-left text-xs text-muted transition-colors hover:border-info/40 hover:text-paper"
      >
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded bg-ink-700 text-[10px] uppercase text-faint">{isImage ? 'img' : mime.split('/')[1]?.slice(0, 4) ?? 'doc'}</span>
        <span className="max-w-40 truncate">{fileName}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={fileName} wide>
        {isImage ? (
          <img src={src} alt={fileName} className="mx-auto max-h-[65vh] rounded-lg hairline" />
        ) : (
          <p className="text-sm text-muted">
            Preview not supported for this file type.{' '}
            <a href={src} target="_blank" rel="noreferrer" className="text-info underline">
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
