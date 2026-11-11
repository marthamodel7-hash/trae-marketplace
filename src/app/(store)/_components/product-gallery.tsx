'use client';

import { useState } from 'react';
import clsx from 'clsx';

export type GalleryImage = { url: string; alt: string | null };

const PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="750"><rect width="100%" height="100%" fill="#141418"/><text x="50%" y="50%" fill="#3a3a45" font-family="sans-serif" font-size="16" text-anchor="middle">No image yet</text></svg>',
  );

/** 4:5 gallery with thumbnails; keyboard-reachable. */
export function ProductGallery({ images, title }: { images: GalleryImage[]; title: string }) {
  const [idx, setIdx] = useState(0);
  const src = images[idx]?.url || PLACEHOLDER;
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row">
      {images.length > 1 && (
        <div className="flex gap-2 sm:flex-col" role="tablist" aria-label="Product images">
          {images.map((im, i) => (
            <button
              key={im.url + i}
              type="button"
              role="tab"
              aria-selected={i === idx}
              aria-label={`View image ${i + 1}`}
              onClick={() => setIdx(i)}
              className={clsx(
                'overflow-hidden rounded-lg border transition-colors',
                i === idx ? 'border-signal/70' : 'border-hairline opacity-60 hover:opacity-100',
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={im.url} alt="" className="size-16 object-cover" />
            </button>
          ))}
        </div>
      )}
      <div className="relative flex-1 overflow-hidden rounded-card hairline bg-ink-900">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={title} className="aspect-[4/5] w-full object-cover" />
      </div>
    </div>
  );
}
