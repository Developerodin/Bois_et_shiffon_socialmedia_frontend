"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { VideoOff } from "lucide-react";
import { PictureStage } from "@/components/workspace/picture-stage";
import { useStableSignedUrl } from "@/components/workspace/post-thumb";
import type { MockProps } from "@/components/workspace/post-preview/types";
import { cn } from "@/lib/utils";

/** The account's avatar: its initial on a neutral circle (owner, 2026-12-08 Q4: no stored account picture). */
export function Avatar({ name, className }: { name: string; className?: string }) {
  const initial = (name.replace(/^@/, "").trim()[0] ?? "?").toUpperCase();
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-neutral-200 font-semibold text-neutral-700", className)}>
      {initial}
    </span>
  );
}

/** Text with its hashtags, mentions and links in the platform's link colour. */
export function Linked({ text, linkClass }: { text: string; linkClass: string }) {
  const parts = text.split(/(#[\p{L}\p{N}_]+|@[\w.]+|https?:\/\/\S+)/u);
  return <>{parts.map((p, i) => (i % 2 ? <span key={i} className={linkClass}>{p}</span> : p))}</>;
}

/**
 * Where a platform folds long text: the first `limit` characters (UTF-16 units, as `.length` counts), never splitting
 * a character or an emoji sequence (whole graphemes only), cut back to the last space or line break when one falls in
 * the last 40% (else mid-word), trailing whitespace dropped; null when the text fits whole (or the fold would be empty).
 */
export function foldText(text: string, limit: number): string | null {
  if (text.length <= limit) return null;
  let cut = "";
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)) {
    if (cut.length + segment.length > limit) break;
    cut += segment;
  }
  // The last whitespace (a space or a line break).
  const at = cut.search(/\s\S*$/);
  const short = (at > limit * 0.6 ? cut.slice(0, at) : cut).replace(/\s+$/, "");
  return short ? short : null;
}

/**
 * The platform's "… more" / "See more": the first `limit` characters (cut at a word), and the rest behind a button that
 * opens it here, keeping keyboard focus in the text it opened. `spaced`: a space before the button (X's "Show more").
 * Local only.
 */
export function Expandable({ text, limit, more, render, moreClass, spaced }: { text: string; limit: number; more: string; render: (t: string) => ReactNode; moreClass: string; spaced?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (open && opened.current) ref.current?.focus();
  }, [open]);
  const short = foldText(text, limit);
  if (open || short === null) return <span ref={ref} tabIndex={-1} className="focus:outline-none">{render(text)}</span>;
  return (
    <>
      {render(short)}
      {spaced && " "}
      <button
        type="button"
        onClick={() => {
          opened.current = true;
          setOpen(true);
        }}
        className={cn("rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", moreClass)}
      >
        {more}
      </button>
    </>
  );
}

/** A platform's own type: system UI fonts, so the mock doesn't read as Espanda's own Inter. */
export const PLATFORM_FONT = { fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" } as const;

/**
 * A post's own video (its first frame as the poster, `#t=0.1`), contained in its frame; no video, or one that can't
 * play: a message in its place (a failure is reported once as "video", which re-signs then gives up). `nonce`: as the
 * pictures' (PictureStage): a fresh link is taken when it changes, else the same video keeps the link it plays from.
 */
export function PostVideo({ video, failed, onFailed, label, nonce }: { video: { url: string | null } | null; failed: ReadonlySet<string>; onFailed: (key: string) => void; label: string; nonce: number }) {
  const url = video?.url ?? null;
  if (!url || failed.has("video")) {
    return (
      <div role="img" aria-label="The video couldn't be played" className="flex size-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-neutral-300">
        <VideoOff aria-hidden className="size-7" />
        {video ? "The video couldn't be played." : "This version has no video."}
      </div>
    );
  }
  return <StableVideo key={nonce} url={url} onError={() => onFailed("video")} label={label} />;
}

/** Keyed by its object, so reading the preview again (a new link to the same video) doesn't stop it playing. */
function StableVideo({ url, onError, label }: { url: string; onError: () => void; label: string }) {
  const src = useStableSignedUrl(url);
  return <video key={src} src={`${src}#t=0.1`} controls playsInline preload="metadata" onError={onError} aria-label={label} className="size-full object-contain" />;
}

/**
 * A post's pictures one at a time, with arrows and "n/total" when there are several, at the first one's shape, held between `min` and `max` (width / height) as the platform's feed holds it;
 * none: nothing (a text post). Built on PictureStage: a missing or broken picture says so in place.
 */
export function PostPictures({ view, keys, label, min, max, frame, failed, onFailed, nonce, alt }: Pick<MockProps, "view" | "failed" | "onFailed" | "nonce"> & { keys: readonly string[]; label: string; min: number; max: number; frame: string; alt?: string | null }) {
  const [ratio, setRatio] = useState(Math.max(min, Math.min(max, 1)));
  const [at, setAt] = useState(0);
  if (!keys.length) return null;
  const pictures = keys.map((key) => view.pictures.find((p) => p.key === key) ?? { key, url: null });
  const index = Math.min(at, keys.length - 1);
  return (
    <PictureStage nonce={nonce} pictures={pictures} at={index} onAt={setAt} failed={failed} onFailed={onFailed} frame={frame} frameStyle={{ aspectRatio: String(ratio) }} controls="overlay" label={label} alt={alt ?? undefined} onLoad={(key, w, h) => key === keys[0] && w && h && setRatio(Math.max(min, Math.min(max, w / h)))}
      overlay={keys.length > 1 ? <span className="absolute right-3 top-3 rounded-full bg-neutral-900/70 px-2 py-0.5 text-xs font-medium tabular-nums text-white">{index + 1}/{keys.length}</span> : null} />
  );
}
