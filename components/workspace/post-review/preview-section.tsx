"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, ImageOff, Pencil, Plus, Trash2 } from "lucide-react";
import { errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { ContentItem } from "@/components/workspace/content-panels";
import { AddPictures, type Release } from "@/components/workspace/release-panel";
import { addPhotosEdit, altTextEdit, draftPictureCount, EDITABLE, photoShortfall, removePhotoEdit } from "@/components/workspace/release";
import { useStableSignedUrl } from "@/components/workspace/post-thumb";
import { fetchShared } from "@/components/workspace/use-job";
import { pictureChips, previewPictures, slideNotes } from "@/components/workspace/post-review/review-state";
import { CHANNEL_PROVIDER } from "@/lib/social-channels";
import { cn } from "@/lib/utils";
import { CHANNEL_IMAGES, CHANNEL_SPEC, type SpecChannel } from "@/shared";

/** What a format's preview shows (owner's per-format matrix, plan §7). */
export type PreviewKind = "pictures" | "video" | "none";
/**
 * Stories show their frames (StoryFrames) and Studio reels their Reels block: no picture stage, no Add or Remove (a
 * Studio reel's photoUrls is a stand-in cover, not a post picture). Non-Studio reels and YouTube show their video.
 */
export function previewKind(item: Pick<ContentItem, "channel" | "studio">): PreviewKind {
  if (item.channel === "INSTAGRAM_STORY" || item.studio) return "none";
  if (item.channel === "INSTAGRAM_REEL" || item.channel === "YOUTUBE_VIDEO") return "video";
  return (CHANNEL_IMAGES as Record<string, readonly [number, number]>)[item.channel]?.[1] ? "pictures" : "none";
}



/**
 * The drawer's Preview: the draft under review as it will look, before anything else. Pictures in the order of the
 * draft (its version's own, never placeholders or other media), with a pager, thumbnails, the slide notes (not posted)
 * and the alt text; or the video for reels and YouTube. Pictures are added and removed here, each a new version that
 * goes through Quality and approval again.
 * `onMediaReady`: whether every picture of the version under review rendered; Approve stays off until it has.
 * `release`: the post view (requirements, the video); `editing`: the draft editor is open (Add and Remove wait).
 * `onAltEditing`: whether the alt text field is open; the drawer hides Approve meanwhile (owner, 2026-12-04).
 */
export function PreviewSection({ base, item, release, perms, editing, onChanged, onMediaReady, onAltEditing, onOwnSave }: { base: string; item: ContentItem; release?: Release; perms: readonly string[]; editing: boolean; onChanged: () => void; onMediaReady: (ready: boolean) => void; onAltEditing?: (open: boolean) => void; /** A save made here, by the version it was made against (the release panel re-pins Approve to it). */ onOwnSave?: (from: number) => void }) {
  const kind = previewKind(item);
  const b = item.latest?.body;
  const pictures = useMemo(() => previewPictures(b?.photoKeys, item.latest?.photoUrls), [b?.photoKeys, item.latest?.photoUrls]);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const ready = kind !== "pictures" || pictures.every((p) => p.url && !failed.has(p.key));
  useEffect(() => onMediaReady(ready), [ready, onMediaReady]);
  // A new version's pictures start afresh.
  const version = item.latest?.version ?? null;
  useEffect(() => setFailed(new Set()), [version]);

  if (kind === "none" || !item.latest) return null;
  const provider = CHANNEL_PROVIDER[item.channel] ?? null;
  const [min, max] = (CHANNEL_IMAGES as Record<string, readonly [number, number]>)[item.channel] ?? [0, 0];
  const counted = draftPictureCount(provider, b?.photoKeys ?? []);
  // Add and Remove are edits: only where the server takes one, not while the editor is open (its save would then be
  // refused as stale), and for people who can edit.
  const canChange = perms.includes("content.create") && EDITABLE.includes(item.status) && !item.studio;
  const short = photoShortfall({ photoCount: counted.usable, minImages: min, maxImages: max });
  // Room for more: people who can edit add pictures up to the channel's most, not only when the draft is short (owner,
  // 2026-12-04). Counted from the usable ones, as addPhotosEdit counts them (Instagram's non-JPEGs come off).
  const room = canChange && max > 0 && counted.usable < max;
  const url = `${base}/content/${encodeURIComponent(item.id)}`;
  async function act(body: object, from: number) {
    await request(url, { method: "POST", body: JSON.stringify(body) });
    onOwnSave?.(from);
    // The control that saved may go with the new version (the Add form at the channel's most): focus stays in the
    // Preview instead of falling to the page's start.
    requestAnimationFrame(() => {
      const el = document.activeElement;
      if (!el || el === document.body || !el.isConnected) document.getElementById("preview-h")?.focus({ preventScroll: true });
    });
    // The post view every panel shares (the release panel's), then the list the drawer reads.
    await fetchShared(url, true).catch(() => undefined);
    onChanged();
  }

  return (
    <section aria-labelledby="preview-h" className="flex flex-col gap-3 border-t border-border pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="preview-h" data-review tabIndex={-1} className="text-sm font-semibold focus-visible:outline-none">Preview</h2>
        {kind === "pictures" && min > 1 && (
          <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", counted.usable < min ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-muted text-muted-foreground")}>
            {counted.usable} / {min} minimum
          </span>
        )}
      </div>
      {kind === "video" ? (
        <VideoStage release={release} reel={item.channel === "INSTAGRAM_REEL"} />
      ) : (
        <MediaStage
          pictures={pictures}
          provider={provider}
          maxImages={max}
          slides={item.channel === "INSTAGRAM_CAROUSEL" ? (b?.slides ?? []) : []}
          failed={failed}
          onFailed={(key) => setFailed((f) => new Set(f).add(key))}
          showAdd={room && !editing}
          version={version}
          // Sent against the version the confirm box was opened on (MediaStage closes it when a newer one arrives).
          remove={canChange && b ? (key, at) => act(removePhotoEdit(at, b, key), at) : undefined}
          editing={editing}
          nextVersion={(version ?? 0) + 1}
        />
      )}
      {kind === "pictures" && b && (
        <AltText
          channel={item.channel}
          text={b.altText ?? ""}
          // Saved against the version the field was opened on: a newer one meanwhile is refused (409), the text kept.
          save={canChange && !editing && version !== null ? (alt, at) => act(altTextEdit(at, b, alt), at) : undefined}
          version={version}
          editing={editing}
          onOpenChange={onAltEditing}
        />
      )}
      {!ready && <p role="status" className="text-sm text-destructive">Every picture has to show before this draft can be approved.</p>}
      {kind === "pictures" && (short > 0 || room) && release && version !== null && (
        <div id="add-pictures">
          {editing ? (
            <p className="text-sm text-muted-foreground">Save or cancel your edit first: adding pictures saves a new draft.</p>
          ) : (
            <AddPictures
              base={base}
              requirements={release.requirements}
              counted={counted}
              version={version}
              approved={item.status === "APPROVED"}
              intro={short > 0 ? undefined : `Add more pictures: ${item.status === "APPROVED" ? "the approved draft" : "this draft"} has ${counted.usable} of the ${max} this channel posts.`}
              addPhotos={canChange && b ? (added) => act(addPhotosEdit(version, b, added, provider), version) : undefined}
            />
          )}
        </div>
      )}
    </section>
  );
}

/** One picture, its signed link kept steady across the list's polls (a new link per read would reload it). */
function StablePicture({ url, alt, className, eager, onError }: { url: string; alt: string; className: string; eager?: boolean; onError: () => void }) {
  const src = useStableSignedUrl(url);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a signed storage link
  return <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={onError} className={className} />;
}

/**
 * The picture stage: the active picture large at Instagram's 4:5 (contained, so nothing is cropped away), ‹ › and the
 * arrow keys, "n / total", numbered thumbnails, chips per picture, the active slide's note, and Remove with a confirm
 * step. Full originals: the active one loads first, the thumbnails lazily. ponytail: server-side thumbnails if
 * carousels get heavy (10 originals of up to 4 MB).
 */
function MediaStage({ pictures, provider, maxImages, slides, failed, onFailed, showAdd, remove, editing, nextVersion, version }: {
  pictures: { key: string; url: string | null }[];
  provider: string | null;
  maxImages: number;
  slides: readonly string[];
  failed: ReadonlySet<string>;
  onFailed: (key: string) => void;
  showAdd: boolean;
  /** Takes picture `key` off draft `version` (the one the confirm box was opened on). */
  remove?: (key: string, version: number) => Promise<void>;
  editing: boolean;
  nextVersion: number;
  version: number | null;
}) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);
  // The picture the confirm box asks about, pinned when it opens: its position (for the words), key and draft version.
  const [confirm, setConfirm] = useState<{ index: number; key: string; version: number } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = pictures.length;
  const at = Math.min(active, Math.max(0, total - 1));
  // A new version (another person's save, the Creator's rewrite) closes the box: what it asked about may have moved.
  useEffect(() => setConfirm(null), [version, total]);
  const keepRef = useRef<HTMLButtonElement>(null);
  const trashRefs = useRef(new Map<string, HTMLButtonElement>());
  const confirmKey = confirm?.key;
  // Set when the box closes because its picture was removed: that trash button is about to go.
  const removed = useRef(false);
  // The box takes focus when it opens (Keep it, the safe choice) and gives it back to its trash button when it closes.
  // After a removal (or when a new version dropped that picture) the button is gone: focus goes to the Preview heading
  // (tabIndex -1), not to the page's start.
  useEffect(() => {
    if (!confirmKey) return;
    const trash = trashRefs.current;
    keepRef.current?.focus();
    return () => {
      const button = removed.current ? undefined : trash.get(confirmKey);
      removed.current = false;
      (button?.isConnected ? button : document.getElementById("preview-h"))?.focus({ preventScroll: true });
    };
  }, [confirmKey]);
  const notes = slideNotes(slides, total);
  if (!total) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">No pictures on this draft yet.</p>
        {showAdd && <AddTile />}
        {slides.length > 0 && <ExtraNotes notes={notes.extra} />}
      </div>
    );
  }
  const go = (n: number) => setActive((n + total) % total);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    go(e.key === "ArrowLeft" ? at - 1 : at + 1);
  };
  const p = pictures[at]!;
  const shown = p.url && !failed.has(p.key);
  async function doRemove(c: { key: string; version: number }) {
    if (!remove || c.version !== version) return;
    setPending(true);
    setError(null);
    try {
      await remove(c.key, c.version);
      removed.current = true;
      setConfirm(null);
      setActive((a) => Math.max(0, Math.min(a, total - 2)));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-col gap-2">
      {/* The stage takes the arrow keys while it (or a control in it) has focus. */}
      <div role="group" aria-roledescription="carousel" aria-label="Pictures on this draft" tabIndex={0} onKeyDown={onKey} className="flex flex-col gap-2 rounded-xl border border-border bg-muted/40 p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <div className="relative mx-auto aspect-[4/5] w-full max-w-sm overflow-hidden rounded-lg bg-muted">
          {shown ? (
            <button type="button" onClick={() => setZoom(true)} className="size-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={`Picture ${at + 1}, full size`}>
              <StablePicture key={p.key} url={p.url!} alt={`Picture ${at + 1} of ${total}`} eager onError={() => onFailed(p.key)} className="size-full object-contain" />
            </button>
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center text-sm text-muted-foreground">
              <ImageOff aria-hidden className="size-6" /> Picture {at + 1} couldn&rsquo;t be shown
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button type="button" size="icon" variant="outline" onClick={() => go(at - 1)} disabled={total < 2} aria-label="Previous picture"><ChevronLeft aria-hidden /></Button>
          <p className="text-xs tabular-nums text-muted-foreground" aria-live="polite">{at + 1} / {total}</p>
          <Button type="button" size="icon" variant="outline" onClick={() => go(at + 1)} disabled={total < 2} aria-label="Next picture"><ChevronRight aria-hidden /></Button>
        </div>
        {pictureChips(p.key, at, total, provider, maxImages).length > 0 && (
          <ul aria-label={`About picture ${at + 1}`} className="flex flex-wrap gap-1">
            {pictureChips(p.key, at, total, provider, maxImages).map((c) => (
              <li key={c} className={cn("rounded-full border px-2 py-0.5 text-xs", c === "Cover" ? "border-border bg-background" : "border-destructive/40 bg-destructive/10 text-destructive")}>{c}</li>
            ))}
          </ul>
        )}
        {notes.paired[at] && <p className="text-sm"><span className="text-muted-foreground">Slide {at + 1} note (not posted): </span>{notes.paired[at]}</p>}
      </div>
      <ul aria-label="Pictures" className="flex flex-wrap gap-4">
        {pictures.map((q, n) => (
          <li key={q.key} className="relative">
            <button
              type="button"
              aria-current={n === at ? "true" : undefined}
              aria-label={`Picture ${n + 1}`}
              onClick={() => setActive(n)}
              className={cn("grid size-14 place-items-center overflow-hidden rounded-md border bg-muted text-xs text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", n === at ? "border-foreground ring-1 ring-foreground" : "border-border")}
            >
              {q.url && !failed.has(q.key) ? <StablePicture url={q.url} alt="" onError={() => onFailed(q.key)} className="size-14 object-cover" /> : n + 1}
            </button>
            {remove && !editing && (
              // 24 px to look at, 44 px to touch: the ::before reaches 10 px past each edge. Set 4 px out from the corner,
              // the touch area ends 14 px past the thumbnail, inside the list's 16 px gap: a tap on the next picture
              // (or the row below) never lands on this one's Remove (review L4).
              <button
                type="button"
                ref={(el) => {
                  if (el) trashRefs.current.set(q.key, el);
                  else trashRefs.current.delete(q.key);
                }}
                onClick={() => version !== null && setConfirm({ index: n, key: q.key, version })}
                aria-label={`Remove picture ${n + 1}`}
                className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full border border-border bg-background text-muted-foreground before:absolute before:-inset-2.5 before:content-[''] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 aria-hidden className="size-3.5" />
              </button>
            )}
          </li>
        ))}
        {showAdd && <li><AddTile /></li>}
      </ul>
      {confirm !== null && (
        <div role="alertdialog" aria-labelledby="remove-confirm" className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm">
          <p id="remove-confirm">Remove picture {confirm.index + 1}{notes.paired[confirm.index] ? " and its slide note" : ""}? Saving makes draft v{nextVersion}: it goes through the quality check and needs approval again. The removal is noted in the post&rsquo;s history.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="destructive" disabled={pending} onClick={() => void doRemove(confirm)}>{pending ? "Removing…" : `Remove picture ${confirm.index + 1}`}</Button>
            <Button ref={keepRef} size="sm" variant="ghost" disabled={pending} onClick={() => setConfirm(null)}>Keep it</Button>
          </div>
        </div>
      )}
      {editing && remove && <p className="text-xs text-muted-foreground">Save or cancel your edit first: removing a picture saves a new draft.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <ExtraNotes notes={notes.extra} />
      <Dialog open={zoom && !!shown} onOpenChange={setZoom}>
        <DialogContent aria-describedby={undefined} className="w-auto max-w-[calc(100%-2rem)] p-3 sm:p-3">
          <DialogTitle className="sr-only">Picture {at + 1}</DialogTitle>
          {shown && <StablePicture url={p.url!} alt={`Picture ${at + 1} full size`} eager onError={() => onFailed(p.key)} className="max-h-[85vh] w-auto rounded-lg" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The dashed "+": only when the draft is short of pictures and this person can add; it leads to Add pictures. */
function AddTile() {
  const go = () => {
    const el = document.getElementById("add-pictures");
    el?.scrollIntoView({ block: "nearest" });
    el?.querySelector<HTMLButtonElement>("button")?.focus();
  };
  return (
    <button type="button" onClick={go} aria-label="Add pictures" className="grid size-14 place-items-center rounded-md border border-dashed border-border text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Plus aria-hidden className="size-5" />
    </button>
  );
}

function ExtraNotes({ notes }: { notes: { n: number; text: string }[] }) {
  if (!notes.length) return null;
  return (
    <div className="text-sm">
      <p className="text-xs font-medium text-muted-foreground">Slide notes without a picture (not posted)</p>
      <ol className="mt-1 flex flex-col gap-1">
        {notes.map((s) => <li key={s.n}><span className="text-muted-foreground">Slide {s.n}: </span>{s.text}</li>)}
      </ol>
    </div>
  );
}

/** A reel's or YouTube post's video: the one on the draft, as the approver watches it before it goes out. */
function VideoStage({ release, reel }: { release?: Release; reel: boolean }) {
  if (!release || release.videoUrl === undefined) return <p className="text-sm text-muted-foreground">Loading the video…</p>;
  if (release.videoUrl) return <video src={release.videoUrl} controls playsInline preload="metadata" className="max-h-80 w-full rounded-lg border border-border bg-black" aria-label="The video this post uploads" />;
  if (reel && release.hasVideo === false) return <p className="text-sm text-muted-foreground">No approved video: this reel has no video yet. Choose one under Approval and publishing.</p>;
  return <p className="text-sm text-destructive">{reel ? "This reel’s video can’t be shown. Choose it again under Approval and publishing." : "This post’s video can’t be shown. Make the post again from its video."}</p>;
}

/**
 * The draft's alt text in the Preview: shown where the channel sends it (CHANNEL_SPEC altText: per post, or one value
 * for every carousel picture), hidden where it doesn't. People who can edit add, change or clear it here; saving makes
 * a new version (Quality and a fresh approval), through the same edit as every other save. The channel's limit
 * (CHANNEL_SPEC fields.altText, Pinterest 500) is checked before sending, as the server checks it.
 * `onOpenChange`: told true when the field opens and false when it closes (saved, cancelled, or the field goes away).
 */
export function AltText({ channel, text, save, version, editing, onOpenChange }: { channel: string; text: string; save?: (alt: string, version: number) => Promise<void>; version: number | null; editing: boolean; onOpenChange?: (open: boolean) => void }) {
  const spec = CHANNEL_SPEC[channel as SpecChannel];
  const [open, setOpen] = useState<{ version: number } | null>(null);
  const [value, setValue] = useState(text);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const dirty = !!open && value.trim() !== text.trim();
  useUnsavedGuard(dirty, { label: "the alt text", save: () => submit(), discard: () => close() });
  useEffect(() => {
    if (!open) return;
    fieldRef.current?.focus();
    // The whole form, Save included, in view on a phone: focus alone scrolls only the field into view. A frame later,
    // once the drawer's footer has emptied (Approve hides while this is open) and the body has its room.
    const f = requestAnimationFrame(() => formRef.current?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(f);
  }, [open]);
  // The cleanup tells the caller it closed, also when the Preview unmounts with the field open.
  const isOpen = !!open;
  useEffect(() => {
    if (!isOpen) return;
    onOpenChange?.(true);
    return () => onOpenChange?.(false);
  }, [isOpen, onOpenChange]);
  if (!spec || spec.altText === "none") return null;
  const max = spec.fields.altText;
  const how = spec.altText === "sentOnce" ? "sent, one for every picture" : "sent";
  function close() {
    setOpen(null);
    setError(null);
    requestAnimationFrame(() => (editRef.current ?? document.getElementById("preview-h"))?.focus({ preventScroll: true }));
  }
  async function submit(): Promise<boolean> {
    if (!save || !open) return false;
    if (max && value.trim().length > max) {
      setError(`Alt text takes at most ${max} characters here.`);
      return false;
    }
    setPending(true);
    setError(null);
    try {
      await save(value.trim(), open.version);
      close();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setPending(false);
    }
  }
  if (open) {
    return (
      <form
        ref={formRef}
        className="flex scroll-mb-4 flex-col gap-2 rounded-lg border border-border p-3"
        aria-label="Edit alt text"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <span className="flex justify-between gap-2">
          <label htmlFor="alt-edit" className="text-sm font-medium">Alt text <span className="font-normal text-muted-foreground">({how})</span></label>
          {max && <span className={cn("text-xs tabular-nums", value.trim().length > max ? "text-destructive" : "text-muted-foreground")}>{value.trim().length}/{max}</span>}
        </span>
        <Textarea id="alt-edit" ref={fieldRef} value={value} onChange={(e) => setValue(e.target.value)} rows={3} placeholder="Describe the picture for people who can't see it" />
        <p className="text-xs text-muted-foreground">Saving makes draft v{open.version + 1}: it goes through the quality check and needs approval again.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="min-h-11" disabled={pending || !dirty}>{pending ? "Saving…" : value.trim() ? "Save alt text" : "Save without alt text"}</Button>
          {value && <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={() => { setValue(""); fieldRef.current?.focus(); }}>Clear</Button>}
          <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={close}>Cancel</Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 text-xs text-muted-foreground">
        {text ? <>Alt text ({how}): {text}</> : <>No alt text ({how} when added).</>}
      </p>
      {save && !editing && version !== null && (
        <Button
          ref={editRef}
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-11"
          onClick={() => {
            setValue(text);
            setOpen({ version });
          }}
        >
          <Pencil aria-hidden /> {text ? "Edit alt text" : "Add alt text"}
        </Button>
      )}
    </div>
  );
}
