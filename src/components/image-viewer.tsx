"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Btn, btnClass } from "./ui";

export type ViewerImage = {
  key: string;
  src: string;
  title: string;
  meta?: ReactNode;
  download?: string;
  actions?: ReactNode;
};

export default function ImageViewer({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: ViewerImage[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const img = images[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      else if (e.key === "ArrowRight" && index < images.length - 1)
        onIndex(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, images.length, onIndex, onClose]);

  if (!img) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={img.title}
    >
      <div className="w-full max-w-4xl my-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-2">
          {images.length > 1 && (
            <span className="text-2xs font-mono text-muted tabular-nums">
              {index + 1} / {images.length}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            {images.length > 1 && (
              <>
                <Btn
                  variant="ghost"
                  size="sm"
                  disabled={index <= 0}
                  onClick={() => onIndex(index - 1)}
                  title="Previous image (←)"
                >
                  ← Previous
                </Btn>
                <Btn
                  variant="ghost"
                  size="sm"
                  disabled={index >= images.length - 1}
                  onClick={() => onIndex(index + 1)}
                  title="Next image (→)"
                >
                  Next →
                </Btn>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-xs text-muted hover:text-ink border border-line hover:border-muted/60 rounded-md px-3 min-h-8 inline-flex items-center transition-colors"
            >
              ✕ close
            </button>
          </div>
        </div>
        <div className="border border-line bg-panel rounded-lg overflow-hidden">
          <div className="bg-black/60 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.src}
              alt={img.title}
              className="max-w-full max-h-[75vh] object-contain"
            />
          </div>
          <div className="px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm text-ink truncate" title={img.title}>
                {img.title}
              </p>
              {img.meta && <p className="text-2xs text-muted">{img.meta}</p>}
            </div>
            <div className="flex items-center gap-1.5">
              {img.download !== undefined && (
                <a
                  href={img.src}
                  download={img.download}
                  className={btnClass("ghost", "sm")}
                >
                  Download
                </a>
              )}
              {img.actions}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
