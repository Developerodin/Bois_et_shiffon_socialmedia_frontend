"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useStableSignedUrl } from "@/components/workspace/post-thumb";
import { cn } from "@/lib/utils";

export type StagePicture = { key: string; url: string | null };

/** One picture, its signed link kept steady across the list's polls (a new link per read would reload it). */
export function StablePicture({ url, alt, className, eager, onError, onLoad }: { url: string; alt: string; className: string; eager?: boolean; onError: () => void; onLoad?: (w: number, h: number) => void }) {
  const src = useStableSignedUrl(url);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
  return <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={onError} onLoad={(e) => onLoad?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} className={className} />;
}

/**
 * The view-only picture stage shared by the drawer's Preview (MediaStage, which adds Remove and Add around it) and the
 * Post Preview's platform mocks: the active picture contained in `frame` (nothing cropped), a tap for full size,
 * ‹ › arrows and the arrow keys, swipe on touch, and a placeholder in place of a picture that can't be shown (never
 * another picture). `controls`: "row" puts ‹ n / total › under the picture (the drawer); "overlay" puts the arrows on
 * the picture and leaves the dots and the count to the caller (Instagram).
 */
export function PictureStage({ pictures, at, onAt, failed, onFailed, frame, frameStyle, controls = "row", label, overlay, onLoad, nonce = 0, alt }: {
  pictures: readonly StagePicture[];
  at: number;
  onAt: (n: number) => void;
  failed: ReadonlySet<string>;
  onFailed: (key: string) => void;
  /** The picture box's classes (its aspect ratio and width). */
  frame: string;
  /** The box's inline style (an aspect ratio worked out from the first picture). */
  frameStyle?: CSSProperties;
  controls?: "row" | "overlay";
  label: string;
  /** Drawn over the picture (an Instagram count, a Pin's Save). */
  overlay?: ReactNode;
  /** The picture's alt text as the platform receives it (Threads); else "Picture n of total". */
  alt?: string;
  onLoad?: (key: string, w: number, h: number) => void;
  /**
   * Bumped by a caller that fetched fresh links on purpose (the Post Preview's one re-sign after a failed load): the
   * picture remounts and takes the new link. A new link for the same picture on a poll keeps the held one (as
   * useStableSignedUrl intends): the drawer passes nothing.
   */
  nonce?: number;
}) {
  const [zoom, setZoom] = useState(false);
  const total = pictures.length;
  const p = pictures[at];
  const shown = !!p?.url && !failed.has(p.key);
  const go = (n: number) => total > 0 && onAt((n + total) % total);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    go(e.key === "ArrowLeft" ? at - 1 : at + 1);
  };
  // Swipe: a mostly horizontal move of 40 px or more turns the page.
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const arrow = "absolute top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-neutral-900 shadow-sm disabled:hidden pointer-coarse:size-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div role="group" aria-roledescription="carousel" aria-label={label} tabIndex={0} onKeyDown={onKey} className="flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <div
        className={cn("relative touch-pan-y overflow-hidden", frame)}
        style={frameStyle}
        onPointerDown={(e) => {
          start.current = { x: e.clientX, y: e.clientY };
          swiped.current = false;
        }}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
            swiped.current = true;
            go(dx < 0 ? at + 1 : at - 1);
          }
        }}
      >
        {!p ? null : shown ? (
          <button type="button" onClick={() => (swiped.current ? (swiped.current = false) : setZoom(true))} className="size-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={`Picture ${at + 1}, full size`}>
            <StablePicture key={`${p.key}:${nonce}`} url={p.url!} alt={alt || `Picture ${at + 1} of ${total}`} eager onError={() => onFailed(p.key)} onLoad={(w, h) => onLoad?.(p.key, w, h)} className="size-full object-contain" />
          </button>
        ) : (
          <div role="img" aria-label={`Picture ${at + 1} couldn't be shown`} className="flex size-full flex-col items-center justify-center gap-2 bg-muted p-4 text-center text-sm text-muted-foreground">
            <ImageOff aria-hidden className="size-6" /> Picture {at + 1} couldn&rsquo;t be shown
          </div>
        )}
        {controls === "overlay" && total > 1 && (
          <>
            <button type="button" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous picture" className={cn(arrow, "left-2")}><ChevronLeft aria-hidden className="size-4" /></button>
            <button type="button" onClick={() => go(at + 1)} disabled={at === total - 1} aria-label="Next picture" className={cn(arrow, "right-2")}><ChevronRight aria-hidden className="size-4" /></button>
          </>
        )}
        {overlay}
      </div>
      {controls === "row" && (
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => go(at - 1)} disabled={total < 2} aria-label="Previous picture" className="grid size-9 place-items-center rounded-md border border-border bg-background disabled:opacity-50 pointer-coarse:size-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronLeft aria-hidden className="size-4" /></button>
          <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">{at + 1} / {total}</p>
          <button type="button" onClick={() => go(at + 1)} disabled={total < 2} aria-label="Next picture" className="grid size-9 place-items-center rounded-md border border-border bg-background disabled:opacity-50 pointer-coarse:size-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronRight aria-hidden className="size-4" /></button>
        </div>
      )}
      <Dialog open={zoom && shown} onOpenChange={setZoom}>
        <DialogContent aria-describedby={undefined} className="w-auto max-w-[calc(100%-2rem)] p-3 sm:p-3">
          <DialogTitle className="sr-only">Picture {at + 1}</DialogTitle>
          {shown && p && <StablePicture url={p.url!} alt={`Picture ${at + 1} full size`} eager onError={() => onFailed(p.key)} className="max-h-[85vh] w-auto rounded-lg" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
