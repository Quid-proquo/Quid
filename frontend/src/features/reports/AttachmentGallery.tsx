"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FileText, Play, X } from "lucide-react";
import { toAttachment, type Attachment } from "./report-schema";

export interface AttachmentGalleryProps {
  attachments: string[];
}

/**
 * FE-059: attachment thumbnails with a keyboard-navigable lightbox.
 * Images and videos stream from the IPFS gateway; other files open in a tab.
 * ←/→ move between items, Esc closes, focus returns to the thumbnail.
 */
export function AttachmentGallery({ attachments }: AttachmentGalleryProps) {
  const items = attachments.map(toAttachment).filter((a): a is Attachment => a !== null);
  const [open, setOpen] = useState<number | null>(null);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const thumbs = useRef<Array<HTMLButtonElement | null>>([]);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => {
    setOpen((index) => {
      if (index !== null) queueMicrotask(() => thumbs.current[index]?.focus());
      return null;
    });
  }, []);
  const step = useCallback(
    (delta: number) => setOpen((index) => (index === null ? null : (index + delta + items.length) % items.length)),
    [items.length],
  );

  useEffect(() => {
    if (open === null) return;
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") step(1);
      else if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close, step]);

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No attachments.</p>;
  }

  const current = open === null ? null : items[open];

  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Attachments">
        {items.map((item, index) => (
          <li key={`${item.source}-${index}`}>
            {item.kind === "file" ? (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex aspect-square flex-col items-center justify-center gap-1 border-2 border-foreground bg-card p-2 text-center text-xs"
              >
                <FileText className="size-6" aria-hidden="true" />
                <span className="truncate w-full">{item.name}</span>
              </a>
            ) : (
              <button
                type="button"
                ref={(el) => {
                  thumbs.current[index] = el;
                }}
                onClick={() => setOpen(index)}
                aria-label={`Open attachment ${index + 1} of ${items.length} (${item.kind})`}
                className="relative block aspect-square w-full overflow-hidden border-2 border-foreground bg-card"
              >
                {item.kind === "image" && !broken[item.url] ? (
                  // eslint-disable-next-line @next/next/no-img-element -- gateway content, not optimisable
                  <img
                    src={item.url}
                    alt=""
                    loading="lazy"
                    onError={() => setBroken((b) => ({ ...b, [item.url]: true }))}
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="flex size-full items-center justify-center">
                    {item.kind === "video" ? <Play className="size-8" aria-hidden="true" /> : <FileText className="size-6" aria-hidden="true" />}
                  </span>
                )}
              </button>
            )}
          </li>
        ))}
      </ul>

      {current && open !== null && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={`Attachment ${open + 1} of ${items.length}`}
          tabIndex={-1}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 outline-none"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <button type="button" onClick={close} aria-label="Close" className="absolute right-4 top-4 rounded bg-white/10 p-2 text-white">
            <X className="size-6" aria-hidden="true" />
          </button>
          {items.length > 1 && (
            <button type="button" onClick={() => step(-1)} aria-label="Previous attachment" className="absolute left-2 rounded bg-white/10 p-2 text-white sm:left-4">
              <ChevronLeft className="size-6" aria-hidden="true" />
            </button>
          )}
          <figure className="max-h-full max-w-4xl">
            {current.kind === "video" ? (
              <video key={current.url} src={current.url} controls autoPlay={false} preload="metadata" className="max-h-[80vh] max-w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- gateway content
              <img src={current.url} alt={`Attachment ${open + 1}`} className="max-h-[80vh] max-w-full object-contain" />
            )}
            <figcaption className="mt-2 text-center text-xs text-white/80">
              {open + 1} / {items.length} ·{" "}
              <a href={current.url} target="_blank" rel="noopener noreferrer" className="underline">
                Open original
              </a>
            </figcaption>
          </figure>
          {items.length > 1 && (
            <button type="button" onClick={() => step(1)} aria-label="Next attachment" className="absolute right-2 rounded bg-white/10 p-2 text-white sm:right-4">
              <ChevronRight className="size-6" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </>
  );
}
