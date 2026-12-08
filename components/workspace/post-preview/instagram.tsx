"use client";

import { useState } from "react";
import { Bookmark, Heart, MessageCircle, MoreHorizontal, Send, VideoOff } from "lucide-react";
import { PictureStage } from "@/components/workspace/picture-stage";
import { StoryFrameStrip, type StoryFrameView } from "@/components/workspace/content-panels";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Avatar, Expandable, Linked, PLATFORM_FONT } from "@/components/workspace/post-preview/platform-bits";
import type { MockProps } from "@/components/workspace/post-preview/types";
import { cn } from "@/lib/utils";

const IG_LINK = "text-[#00376b]";
/** Instagram shows the first picture's shape for every slide, between 4:5 (portrait) and 1.91:1 (landscape). */
const clampRatio = (r: number) => Math.min(1.91, Math.max(0.8, r));

function Header({ name, sub }: { name: string; sub?: string }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2.5">
      <Avatar name={name} className="size-8 text-sm ring-2 ring-pink-500/70 ring-offset-2" />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-semibold">{name}</p>
        {sub && <p className="truncate text-xs text-neutral-500">{sub}</p>}
      </div>
      <MoreHorizontal aria-hidden className="size-5 text-neutral-700" />
    </div>
  );
}

/**
 * An Instagram feed post or carousel: the approved pictures in their order at the first one's shape (contained, so
 * nothing is cropped), swipe, arrows, dots and "n/total"; the actions row as icons only (no counts); the caption under
 * it with "… more". A carousel with one picture shows that one picture: the panel says publishing is blocked (the
 * publisher would send it as a single picture, which scheduling refuses for a carousel).
 */
export function InstagramPost({ view, name, device, failed, onFailed, nonce }: MockProps) {
  const f = view.fields.platform === "instagram" ? view.fields : null;
  const [at, setAt] = useState(0);
  const [ratio, setRatio] = useState(1);
  const pictures = view.pictures;
  const total = pictures.length;
  const index = Math.min(at, Math.max(0, total - 1));
  // Expanded: the post opened on desktop, the picture on black at the left, the account, caption and actions at the
  // right (stacked again where the column is too narrow for both).
  const wide = device === "expanded";
  const stage = total ? (
        <PictureStage
          nonce={nonce}
          pictures={pictures}
          at={index}
          onAt={setAt}
          failed={failed}
          onFailed={onFailed}
          frame="w-full bg-neutral-100"
          frameStyle={{ aspectRatio: String(ratio) }}
          controls="overlay"
          label="Instagram pictures"
          onLoad={(key, w, h) => key === pictures[0]?.key && w && h && setRatio(clampRatio(w / h))}
          overlay={total > 1 ? <span className="absolute right-3 top-3 rounded-full bg-neutral-900/70 px-2 py-0.5 text-xs font-medium tabular-nums text-white">{index + 1}/{total}</span> : null}
        />
      ) : (
        <div role="img" aria-label="No picture on this post" className="flex aspect-square w-full items-center justify-center bg-neutral-100 p-6 text-center text-sm text-neutral-500">No picture on this version</div>
      );
  const actions = (
      <div className="relative flex items-center gap-4 px-3 pb-1 pt-2.5" aria-hidden>
        <Heart className="size-6" />
        <MessageCircle className="size-6 -scale-x-100" />
        <Send className="size-6" />
        {total > 1 && (
          <span className="absolute left-1/2 flex -translate-x-1/2 gap-1">
            {pictures.map((p, n) => <span key={p.key + n} className={cn("size-1.5 rounded-full", n === index ? "bg-sky-500" : "bg-neutral-300")} />)}
          </span>
        )}
        <Bookmark className="ml-auto size-6" />
      </div>
  );
  if (wide) {
    return (
      <article aria-label="Instagram post preview" style={PLATFORM_FONT} className="flex w-full flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white text-neutral-900 shadow-sm @2xl:flex-row">
        <div className="@2xl:hidden"><Header name={name} /></div>
        <div className="flex items-center bg-black @2xl:w-[60%]"><div className="w-full">{stage}</div></div>
        <div className="flex min-w-0 flex-col @2xl:w-[40%] @2xl:border-l @2xl:border-neutral-200">
          <div className="hidden border-b border-neutral-200 @2xl:block"><Header name={name} /></div>
          <div className="@2xl:flex-1 @2xl:pt-3"><Caption name={name} text={f?.caption ?? ""} /></div>
          <div className="@2xl:border-t @2xl:border-neutral-200 @2xl:pb-2">{actions}</div>
        </div>
      </article>
    );
  }
  return (
    <article aria-label="Instagram post preview" style={PLATFORM_FONT} className="w-full overflow-hidden rounded-lg border border-neutral-200 bg-white text-neutral-900 shadow-sm">
      <Header name={name} />
      {stage}
      {actions}
      <Caption name={name} text={f?.caption ?? ""} />
    </article>
  );
}

function Caption({ name, text }: { name: string; text: string }) {
  if (!text) return <p className="px-3 pb-3 text-sm text-neutral-500">No caption.</p>;
  return (
    <p className="whitespace-pre-wrap break-words px-3 pb-3 text-sm leading-snug">
      <span className="font-semibold">{name}</span>{" "}
      <Expandable text={text} limit={125} more="… more" moreClass="text-neutral-500" render={(t) => <Linked text={t} linkClass={IG_LINK} />} />
    </p>
  );
}

/**
 * A Reel: the approved video itself at 9:16 (its first frame as the poster, never the Studio cover or the calendar
 * cover picture), the caption over its foot. No video, or one that can't play: a message in its place.
 */
export function InstagramReel({ view, name, failed, onFailed }: MockProps) {
  const f = view.fields.platform === "instagram" ? view.fields : null;
  const url = view.video?.url ?? null;
  const broken = !url || failed.has("video");
  return (
    <article aria-label="Instagram Reel preview" style={PLATFORM_FONT} className="relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-lg bg-black text-white">
      {broken ? (
        <div role="img" aria-label="The video couldn't be played" className="flex size-full flex-col items-center justify-center gap-2 p-6 text-center text-sm text-neutral-300">
          <VideoOff aria-hidden className="size-7" />
          {view.video ? "The video couldn't be played." : "This version has no video."}
        </div>
      ) : (
        // #t=0.1: the browser shows the video's own first frame as its poster.
        <video key={url} src={`${url}#t=0.1`} controls playsInline preload="metadata" onError={() => onFailed("video")} aria-label="The reel's video" className="size-full object-contain" />
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-12 bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-10">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Avatar name={name} className="size-7 text-xs" />
          {name}
        </p>
        {f?.caption && <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap break-words text-sm">{f.caption}</p>}
      </div>
    </article>
  );
}

/**
 * A Story: the chosen version's own rendered frames, 9:16, one at a time with the progress bars and tap left or right to
 * move; below, the whole sequence (StoryFrameStrip, as the drawer shows it). A frame not rendered yet says so in place.
 * No caption: a story posts its frames only.
 */
export function InstagramStory({ view, name, failed, onFailed }: MockProps) {
  const frames = view.frames;
  const [at, setAt] = useState(0);
  const [zoom, setZoom] = useState<StoryFrameView | null>(null);
  const i = Math.min(at, Math.max(0, frames.length - 1));
  const f = frames[i];
  const key = `frame-${f?.n}`;
  const shown = !!f?.url && !failed.has(key);
  return (
    <div className="flex w-full flex-col gap-4">
      <article aria-label="Instagram Story preview" style={PLATFORM_FONT} className="relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-lg bg-neutral-900 text-white">
        {!f ? (
          <p className="flex size-full items-center justify-center p-6 text-center text-sm text-neutral-300">This story has no frames yet.</p>
        ) : shown && f.kind === "video" ? (
          <video key={f.url} src={`${f.url}#t=0.1`} controls playsInline preload="metadata" onError={() => onFailed(key)} aria-label={`Frame ${f.n}`} className="size-full object-cover" />
        ) : shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
          <img key={f.url} src={f.url!} alt={`Frame ${f.n}${f.headline ? `: ${f.headline}` : ""}`} onError={() => onFailed(key)} className="size-full object-cover" />
        ) : (
          <p role="img" aria-label={`Frame ${f.n} isn't rendered yet`} className="flex size-full items-center justify-center p-6 text-center text-sm text-neutral-300">
            {f.url ? `Frame ${f.n} couldn't be shown` : `Frame ${f.n} isn't rendered yet`}
          </p>
        )}
        <div className="absolute inset-x-2 top-2 flex gap-1" aria-hidden>
          {frames.map((x, n) => <span key={x.n} className={cn("h-0.5 flex-1 rounded-full", n <= i ? "bg-white" : "bg-white/40")} />)}
        </div>
        <p className="absolute left-3 top-5 flex items-center gap-2 text-sm font-semibold drop-shadow">
          <Avatar name={name} className="size-7 text-xs" />
          {name}
        </p>
        {frames.length > 1 && (
          <>
            <button type="button" onClick={() => setAt(Math.max(0, i - 1))} disabled={i === 0} aria-label="Previous frame" className="absolute inset-y-16 left-0 w-1/3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white" />
            <button type="button" onClick={() => setAt(Math.min(frames.length - 1, i + 1))} disabled={i === frames.length - 1} aria-label="Next frame" className="absolute inset-y-16 right-0 w-1/3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white" />
          </>
        )}
        {view.story?.cta && <span className="absolute inset-x-0 bottom-6 mx-auto w-fit rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-neutral-900">{view.story.cta}</span>}
      </article>
      {frames.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground" aria-live="polite">Frame {i + 1} of {frames.length}. The sequence, in order:</p>
          <StoryFrameStrip frames={frames.map((x) => (failed.has(`frame-${x.n}`) ? { ...x, url: null } : x))} onZoom={setZoom} />
        </div>
      )}
      <Dialog open={!!zoom?.url} onOpenChange={(o) => !o && setZoom(null)}>
        <DialogContent aria-describedby={undefined} className="w-auto max-w-[calc(100%-2rem)] p-3 sm:p-3">
          <DialogTitle className="sr-only">Frame {zoom?.n}</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage link */}
          {zoom?.url && <img src={zoom.url} alt={`Frame ${zoom.n} full size`} className="max-h-[85vh] w-auto rounded-lg" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
