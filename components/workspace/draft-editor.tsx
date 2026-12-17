"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { captionMaxFor, CHANNEL_SPEC, countedHashtags, hashtagLimitFor, postedLength, postText, type SpecChannel, YOUTUBE_LIMITS, YOUTUBE_PRIVACY, type YouTubePrivacy } from "@/shared";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { ClipPreview, ClipUpload, MadeForKids, PRIVACY_LABEL, REEL_UPLOAD_TEXT, tagList } from "@/components/workspace/youtube-post-fields";
import { FORMAT } from "@/lib/post-card";
import type { ContentItem } from "@/components/workspace/content-panels";
import type { Posted } from "@/components/workspace/post-review/draft-section";
import { ProductPicker, type PickedProduct } from "@/components/workflow/product-picker";
import { brandBase } from "@/lib/tasks-api";
import { MediaManager, picturesProblem, pictureSpec, notesAfter, type PictureOp } from "@/components/workspace/post-editor/media-manager";

type Body = NonNullable<ContentItem["latest"]>["body"];
const EMPTY: Body = { hook: "", caption: "", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" };
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
/**
 * The slide notes as sent, as the server stores them (cleanSlides): a carousel's notes pair with its pictures by
 * position, so a blank note between others keeps its place and only trailing blanks go; elsewhere blank lines go.
 */
export function slideLines(s: string, channel: string): string[] {
  if (channel !== "INSTAGRAM_CAROUSEL") return lines(s);
  const list = s.split("\n").map((l) => l.trim());
  while (list.length && !list[list.length - 1]) list.pop();
  return list;
}

/**
 * Edit the draft by hand. Saving makes a new version that goes to approval (through the Quality check when only an agent's pictures or notes changed);
 * any approval of the old version stops holding, and the editor can't approve their own version.
 */
export function DraftEditor(props: EditorProps) {
  // A story's frames are made on the phone; the web shows them read-only.
  if (props.item.channel === "INSTAGRAM_STORY") {
    return (
      <div className="flex flex-col items-start gap-2 text-sm">
        <p className="text-muted-foreground">Stories are edited on the phone.</p>
        <Button type="button" variant="ghost" onClick={props.onCancel}>Close</Button>
      </div>
    );
  }
  return <TextDraftEditor {...props} />;
}

/** The editor's draft as typed (keys only, never links), for the Post Preview's Unsaved view; `baseVersion`: the version it edits; `channel`: its new type, when changed. */
export type UnsavedDraft = { baseVersion: number; channel?: string; body: Record<string, unknown> };

type EditorProps = {
  url: string;
  item: ContentItem;
  onSaved: () => void;
  onCancel: () => void;
  /**
   * The full-page editor (/calendar/<post>/edit): the fields beside `preview`, the Save row sticky at the bottom with
   * what saving means, and a 409 says the text stays. Without it, the drawer's form as before.
   */
  page?: boolean;
  /** The post as it would go out with the text typed so far (postText, the publisher's own join), shown beside the fields. */
  preview?: (posted: Posted, draft: UnsavedDraft) => ReactNode;
  /** The brand, for the full page's pictures (MediaManager's library); with it, the pictures are edited and saved in order. */
  library?: { workspaceId: string; brandId: string };
};

/**
 * The most products a person links to a post when changing them (owner, 2026-12-03); the server's MAX_EDIT_PRODUCTS
 * (services/publishing.ts) refuses past it. Kept here as a number: moving it into shared/ is a server change.
 */
export const POST_PRODUCTS_MAX = 10;

/** The post's linked products as the picker's chips: named from the list read, by id alone when an older server sent no names. */
export function linkedProducts(item: Pick<ContentItem, "productIds" | "products"> & { latest?: { body: object } | null }): PickedProduct[] {
  const named = item.products ?? [];
  // The latest draft's own list first: the server compares a change against it (saveDraft's linkedIds).
  const own = (item.latest?.body as { productIds?: string[] } | undefined)?.productIds;
  const ids = own ?? item.productIds ?? named.map((p) => p.id);
  return ids.map((id) => ({ id, title: named.find((p) => p.id === id)?.name ?? "Linked product", imageUrl: null, sku: null }));
}


/** The hashtags as they post: each with one "#", as the counter counts them. */
const asTags = (tags: string[]) => tags.map((h) => `#${h.replace(/^#*/, "")}`);

/** "The video and the script stay on v3.": what the chosen type doesn't have comes off the new version only. */
const staysOn = (parts: string[], version: number) =>
  parts.length ? `The ${parts.join(" and the ")} ${parts.length > 1 || parts[0] === "slides" ? "stay" : "stays"} on v${version}.` : null;

function TextDraftEditor({ url, item, onSaved, onCancel, page = false, preview, library }: EditorProps) {
  const start = item.latest?.body ?? EMPTY;
  // The version this edit is based on, fixed when the editor opens: the item prop refreshes every few
  // seconds, and sending the fresh version would silently overwrite someone else's newer save.
  const [baseVersion] = useState(item.latest?.version ?? 0);
  const [hook, setHook] = useState(start.hook ?? "");
  const [caption, setCaption] = useState(start.caption ?? "");
  const [hashtags, setHashtags] = useState((start.hashtags ?? []).join(" "));
  const [slides, setSlides] = useState((start.slides ?? []).join("\n"));
  const [script, setScript] = useState((start.script ?? []).join("\n"));
  const [pinTitle, setPinTitle] = useState(start.pinTitle ?? "");
  const [altText, setAltText] = useState(start.altText ?? "");
  const [pinLink, setPinLink] = useState(start.pinLink ?? "");
  // The full page's pictures, in posting order (MediaManager); sent only when it shows them.
  const hadKeys = start.photoKeys ?? [];
  const [photoKeys, setPhotoKeys] = useState<string[]>(hadKeys);
  // The post's type (Instagram: post, carousel, reel): the form follows the chosen one; sent as `channel` only when it
  // changed. Fixed when the editor opens, as the version is.
  const [savedType] = useState(item.channel);
  const [types] = useState(() => (page && library && item.changeTypes?.length ? Object.keys(FORMAT).filter((c) => c === item.channel || item.changeTypes!.includes(c)) : []));
  const [ch, setType] = useState(savedType);
  const typeDirty = ch !== savedType;
  const [typeNote, setTypeNote] = useState("");
  // A video chosen here, for a post becoming a reel or instead of a saved reel's own.
  const [clip, setClip] = useState<{ key: string; previewUrl: string; title: string } | null>(null);
  const [replacing, setReplacing] = useState(false);
  // A saved reel's own video, to see what is being edited: the post view's signed link (undefined: not read yet).
  const ownVideo = types.length > 0 && savedType === "INSTAGRAM_REEL" && typeof (item.latest?.body as { videoKey?: unknown } | undefined)?.videoKey === "string";
  const [ownLink, setOwnLink] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!ownVideo) return;
    let live = true;
    request<{ videoUrl?: string | null }>(url).then((r) => live && setOwnLink(r.videoUrl ?? null), () => live && setOwnLink(null));
    return () => {
      live = false;
    };
  }, [ownVideo, url]);
  const [uploading, setUploading] = useState(false);
  // The pictures "Keep only the cover" took off: back again when the type changes back before saving.
  const [beforeCover, setBeforeCover] = useState<string[] | null>(null);
  const chooseType = (next: string) => {
    setTypeNote("");
    setType(next);
    if (beforeCover && next !== "INSTAGRAM_POST") {
      setPhotoKeys(beforeCover);
      setBeforeCover(null);
    }
  };
  const growsToCarousel = ch === "INSTAGRAM_POST" && types.includes("INSTAGRAM_CAROUSEL");
  const spec = pictureSpec(ch);
  const editsPictures = !!library && !!spec;
  // The full page's linked products (ProductPicker on the brand's catalogue), sent as productIds only when changed.
  const hadProducts = linkedProducts(item);
  const [products, setProducts] = useState<PickedProduct[]>(hadProducts);
  const productsDirty = !!library && (products.length !== hadProducts.length || products.some((p) => !hadProducts.some((h) => h.id === p.id)));
  // The links of pictures added here, kept while another type hides the pictures.
  const [addedLinks, setAddedLinks] = useState<Record<string, string>>({});
  // The button pressed goes with its line: focus moves to the chosen type.
  const focusType = () => requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[name="ed-type"]:checked')?.focus());
  const changePictures = (keys: string[], op: PictureOp) => {
    setPhotoKeys(keys);
    if (op.kind === "add" && op.photos) setAddedLinks((links) => ({ ...links, ...Object.fromEntries(op.photos!.map((p) => [p.key, p.url])) }));
    if (beforeCover) {
      // The pictures were cut to the cover and are changed again: the others' notes go with them.
      setBeforeCover(null);
      setSlides((s) => s.split("\n")[0]!);
    }
    if (op.kind === "add" && growsToCarousel && keys.length > 1) {
      setType("INSTAGRAM_CAROUSEL");
      setTypeNote(`Now a carousel: an Instagram post with ${CHANNEL_SPEC.INSTAGRAM_CAROUSEL.media.min} to ${CHANNEL_SPEC.INSTAGRAM_CAROUSEL.media.max} pictures.`);
    }
    // Also for a saved carousel shown as another type: its notes must still match if the type changes back.
    if (![ch, savedType].includes("INSTAGRAM_CAROUSEL") || op.kind === "add") return;
    // A carousel's slide notes pair with their pictures by position, so every removal and move is applied to the notes
    // here and the slides sent always line up with the photoKeys sent. (Leaving a removal to the server's drop broke
    // once a move followed: the server drops only when the slides come back unchanged, so the stale notes were moved.)
    setSlides((s) => notesAfter(s, photoKeys.length, op));
  };
  // A YouTube post's settings; its video and Short flag aren't edited here (the server keeps them).
  const yt = start.youtube;
  const [ytTitle, setYtTitle] = useState(yt?.title ?? "");
  const [ytPrivacy, setYtPrivacy] = useState<YouTubePrivacy>(yt?.privacy ?? "public");
  const [ytKids, setYtKids] = useState<boolean | null>(yt?.madeForKids ?? null);
  const [ytTags, setYtTags] = useState((yt?.tags ?? []).join(", "));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const captionRef = useRef<HTMLTextAreaElement>(null);

  // The channel's hashtag limit (CHANNEL_SPEC): Instagram refuses past it, elsewhere the counter only turns red.
  const tagLimit = hashtagLimitFor(ch);
  // Limits shared with server/content/rules.ts, New post and the publish check (Pinterest's is checked in rules only).
  const captionMax = captionMaxFor(ch);
  const body: Body = {
    hook,
    caption,
    hashtags: hashtags.split(/[\s,]+/).filter(Boolean),
    // Changed to a type without them, the slides and the script come off the new version (the old one keeps them).
    slides: typeDirty && ch !== "INSTAGRAM_CAROUSEL" ? [] : slideLines(slides, ch),
    script: typeDirty && ch !== "INSTAGRAM_REEL" ? [] : lines(script),
    pinTitle,
    altText,
    // Only a pin has one; "" tells the server to take it off.
    ...(ch === "PINTEREST_PIN" ? { pinLink: pinLink.trim() } : {}),
  };
  const youtube = ch === "YOUTUBE_VIDEO" ? { title: ytTitle, privacy: ytPrivacy, ...(ytKids === null ? {} : { madeForKids: ytKids }), tags: tagList(ytTags) } : null;
  // Hashtags are added under the caption when it posts (server/services/publishing.ts postText), so they count too.
  const tagText = body.hashtags.map((h) => `#${h.replace(/^#*/, "")}`).join(" ");
  const postLength = postedLength(ch, tagText ? `${caption.trim()}\n\n${tagText}` : caption.trim());
  const tagCount = countedHashtags(ch, body);
  const ytDirty = !!youtube && JSON.stringify(youtube) !== JSON.stringify({ title: yt?.title ?? "", privacy: yt?.privacy ?? "public", ...(yt?.madeForKids === undefined ? {} : { madeForKids: yt.madeForKids }), tags: yt?.tags ?? [] });
  // Only the fields this form edits, read back the way the form reads them: the saved draft also holds pictures,
  // products and claims to confirm, which this form doesn't edit and which must not make an untouched draft "unsaved".
  const startBody: Body = {
    hook: start.hook ?? "",
    caption: start.caption ?? "",
    hashtags: (start.hashtags ?? []).join(" ").split(/[\s,]+/).filter(Boolean),
    slides: slideLines((start.slides ?? []).join("\n"), savedType),
    script: lines((start.script ?? []).join("\n")),
    pinTitle: start.pinTitle ?? "",
    altText: start.altText ?? "",
    ...(ch === "PINTEREST_PIN" ? { pinLink: (start.pinLink ?? "").trim() } : {}),
  };
  // Saved: no longer unsaved while the full page moves on (the drawer's editor unmounts instead).
  const [saved, setSaved] = useState(false);
  const picturesDirty = !!library && JSON.stringify(photoKeys) !== JSON.stringify(hadKeys);
  const savedVideo = (start as { videoKey?: unknown }).videoKey;
  const newVideo = ch === "INSTAGRAM_REEL" ? clip?.key : undefined;
  const videoKey = newVideo ?? (typeDirty ? undefined : typeof savedVideo === "string" ? savedVideo : undefined);
  // Only for a new type or a picture added: an older draft with too many still saves its text, as the server takes it.
  const tooMany = types.length > 0 && (typeDirty || photoKeys.some((k) => !hadKeys.includes(k))) && spec && photoKeys.length > spec.max ? (spec.max === 1 ? "An Instagram post takes 1 picture." : `An Instagram carousel takes ${spec.max} pictures at most.`) : null;
  // What the chosen type doesn't have: what is saved stays on the old version; what was only typed here goes.
  const slidesTyped = slides.trim() !== (start.slides ?? []).join("\n").trim();
  const scriptTyped = script.trim() !== (start.script ?? []).join("\n").trim();
  const leaves = {
    video: typeDirty && savedType === "INSTAGRAM_REEL" && !!savedVideo,
    script: typeDirty && ch !== "INSTAGRAM_REEL" && savedType === "INSTAGRAM_REEL" && !!start.script?.length,
    slides: typeDirty && ch !== "INSTAGRAM_CAROUSEL" && savedType === "INSTAGRAM_CAROUSEL" && !!start.slides?.some((s) => s.trim()),
  };
  const lost = [...(typeDirty && ch !== "INSTAGRAM_REEL" && scriptTyped && script.trim() ? ["script"] : []), ...(typeDirty && ch !== "INSTAGRAM_CAROUSEL" && slidesTyped && slides.trim() ? ["slides"] : []), ...(ch !== "INSTAGRAM_REEL" && clip ? ["video"] : [])];
  const leavesText = [staysOn((["video", "script", "slides"] as const).filter((k) => leaves[k]), baseVersion), lost.length ? `The ${lost.join(" and the ")} you added here won’t be saved with this type.` : null].filter(Boolean).join(" ");
  const dirty = !saved && (typeDirty || !!newVideo || ytDirty || picturesDirty || productsDirty || JSON.stringify(body) !== JSON.stringify(startBody));

  // Leaving the page with unsaved text asks first; the unsaved-changes bar can save it or close the editor.
  useUnsavedGuard(dirty, { label: "this draft", save: submit, discard: onCancel });
  // The publisher's text (shared postText) for the preview, with the hashtags as the counter above counts them.
  const posted: Posted = {
    text: postText({ ...start, caption, hashtags: asTags(body.hashtags) }),
    ...(ch === "PINTEREST_PIN" ? { title: pinTitle.trim() || start.hook?.trim() || item.title, link: pinLink.trim() || null } : {}),
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await submit();
  }

  /** Checks and saves the form; false when it didn't save (the form shows why). The bar's Save calls this too. */
  async function submit(): Promise<boolean> {
    if (!caption.trim()) {
      setError("Write a caption first.");
      captionRef.current?.focus();
      return false;
    }
    if (tagLimit.over === "blocker" && tagCount > tagLimit.max) {
      setError(`Instagram allows ${tagLimit.max} hashtags at most.`);
      return false;
    }
    const pictureProblem = tooMany ?? (editsPictures ? picturesProblem(ch, photoKeys, hadKeys) : null);
    if (pictureProblem) {
      setError(pictureProblem);
      return false;
    }
    setPending(true);
    setError(null);
    try {
      // A draft that names no pictures yet (the first one written here, or an older one) names none from now on: only
      // the approved version's pictures can be published, and pictures are added to it as a new draft.
      // Pictures changed just before the type became a reel are sent too: the first is its calendar cover.
      const pictures = editsPictures || picturesDirty ? { photoKeys } : item.latest?.body.photoKeys === undefined ? { photoKeys: [] } : {};
      await request(url, { method: "POST", body: JSON.stringify({ action: "edit", version: baseVersion, ...(typeDirty ? { channel: ch } : {}), body: { ...body, ...pictures, ...(newVideo ? { videoKey: newVideo } : {}), ...(productsDirty ? { productIds: products.map((p) => p.id) } : {}), ...(youtube ? { youtube } : {}) } }) });
      setSaved(true);
      onSaved();
      return true;
    } catch (err) {
      setError(page ? pageSaveError(err) : errorMessage(err));
      return false;
    } finally {
      setPending(false);
    }
  }

  const field = "flex flex-col gap-1.5";
  const label = "text-sm font-medium";
  const count = (n: number, max: number) => (
    <span className={cn("text-xs tabular-nums", n > max ? "text-destructive" : "text-muted-foreground")}>
      {n}/{max}
    </span>
  );

  return (
    // On the full page a focused field (the alt text last of all on a phone) scrolls clear of the sticky Save row.
    <form onSubmit={save} className={cn("post-fields flex flex-col gap-4", !page && "mt-3", page && "[&_textarea]:scroll-mb-32 [&_input:not([type=checkbox])]:scroll-mb-32")} aria-label="Edit draft">
      <div className={cn(page && "grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start")}>
      <div className={cn("flex min-w-0 flex-col gap-4", page && "rounded-card border border-card-line bg-card p-4 sm:p-5 [&>section]:border-b [&>section]:border-border [&>section]:pb-4")}>
      {!page && (item.status === "AWAITING_APPROVAL" || item.status === "APPROVED") && (
        <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          Saving makes v{baseVersion + 1}, which needs a fresh approval.
        </p>
      )}
      {types.length > 0 && (
        <section aria-labelledby="ed-type-h" className="flex flex-col gap-2">
          <h2 id="ed-type-h" className="text-sm font-medium">Type</h2>
          <SegmentedRadios label="Type" name="ed-type" value={ch} onChange={chooseType} options={types.map((value) => ({ value, label: FORMAT[value]! }))} disabled={uploading || pending} />
          {/* Always there, so the first change is read out too. */}
          <p role="status" className={typeNote ? "text-xs text-muted-foreground" : "sr-only"}>{typeNote}</p>
          {leavesText && <p className="text-xs text-muted-foreground">{leavesText}</p>}
        </section>
      )}
      {types.length > 0 && ch === "INSTAGRAM_REEL" && (
        <section aria-labelledby="ed-video-h" className="flex flex-col gap-2 text-sm">
          <h2 id="ed-video-h" className="font-medium">Video</h2>
          {clip ? (
            <ClipPreview url={clip.previewUrl} title={clip.title} onChange={() => setClip(null)} />
          ) : ownVideo && !replacing ? (
            ownLink === undefined ? (
              <p className="text-xs text-muted-foreground">Loading the video…</p>
            ) : (
              <ClipPreview url={ownLink} title={`The video on v${baseVersion}`} onChange={() => setReplacing(true)} />
            )
          ) : (
            <>
              {ownVideo ? (
                <Button type="button" variant="outline" size="sm" className="self-start" disabled={uploading} onClick={() => setReplacing(false)}>Keep the video on v{baseVersion}</Button>
              ) : (
                <p className="text-xs text-muted-foreground">You can save the reel and add its video later. It can&rsquo;t be approved without one.</p>
              )}
              <ClipUpload base={brandBase(library!.workspaceId, library!.brandId)} kind="reel" help={`${REEL_UPLOAD_TEXT}.`} onClip={(c) => setClip({ key: c.key!, previewUrl: c.previewUrl, title: c.title })} onBusy={setUploading} />
            </>
          )}
          {photoKeys.length > 0 && <p className="text-xs text-muted-foreground">Your pictures aren&rsquo;t posted with a reel. The first one is its cover in the calendar.</p>}
        </section>
      )}
      {editsPictures && library && (
        <MediaManager
          most={growsToCarousel ? CHANNEL_SPEC.INSTAGRAM_CAROUSEL.media.max : undefined}
          note={
            tooMany ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs text-destructive">{tooMany}</p>
                {ch === "INSTAGRAM_POST" && (
                  <Button type="button" variant="outline" size="sm" onClick={() => { setBeforeCover(photoKeys); setPhotoKeys(photoKeys.slice(0, 1)); focusType(); }}>Keep only the cover</Button>
                )}
              </div>
            ) : ch === "INSTAGRAM_CAROUSEL" && photoKeys.length === 1 && types.includes("INSTAGRAM_POST") ? (
              <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => { chooseType("INSTAGRAM_POST"); focusType(); }}>Make it a post</Button>
            ) : growsToCarousel && photoKeys.length === 1 ? (
              <p className="text-xs text-muted-foreground">Add another picture to make it a carousel.</p>
            ) : null
          }
          channel={ch} keys={photoKeys} previews={{ ...addedLinks, ...Object.fromEntries(hadKeys.map((k, n) => [k, item.latest?.photoUrls?.[n] ?? ""]).filter(([, u]) => u)) }} onChange={changePictures} workspaceId={library.workspaceId} brandId={library.brandId} />
      )}
      {library && (
        <section aria-labelledby="ed-products-h" className="flex flex-col gap-2">
          <h2 id="ed-products-h" className="text-sm font-medium">Products <span className="font-normal text-muted-foreground">(from your catalogue)</span></h2>
          <ProductPicker base={brandBase(library.workspaceId, library.brandId)} value={products} onChange={(next) => setProducts(next.map((p) => ({ id: p.id, title: p.title, imageUrl: p.imageUrl, sku: p.sku })))} max={POST_PRODUCTS_MAX} fullNote="the most one post links" />
        </section>
      )}
      {ch === "PINTEREST_PIN" && (
        <div className={field}>
          <span className="flex justify-between"><label htmlFor="ed-pin" className={label}>Pin title</label>{count(pinTitle.length, 100)}</span>
          <Input id="ed-pin" value={pinTitle} onChange={(e) => setPinTitle(e.target.value)} className="h-11" />
        </div>
      )}
      {ch === "PINTEREST_PIN" && (
        <div className={field}>
          <label htmlFor="ed-pin-link" className={label}>Link <span className="font-normal text-muted-foreground">(where the pin leads)</span></label>
          <Input id="ed-pin-link" type="url" inputMode="url" placeholder="https://" value={pinLink} onChange={(e) => setPinLink(e.target.value)} className="h-11" />
          <p className="text-xs text-muted-foreground">Leave empty to lead to the brand&rsquo;s website.</p>
        </div>
      )}
      {ch === "YOUTUBE_VIDEO" && (
        <>
          <div className={field}>
            <span className="flex justify-between"><label htmlFor="ed-yt-title" className={label}>Video title</label>{count(ytTitle.trim().length, YOUTUBE_LIMITS.titleMax)}</span>
            <Input id="ed-yt-title" value={ytTitle} onChange={(e) => setYtTitle(e.target.value)} className="h-11" />
          </div>
          <label className={cn(field, label)}>
            Who can watch it
            <select value={ytPrivacy} onChange={(e) => setYtPrivacy(e.target.value as YouTubePrivacy)} className="h-11 rounded-control border border-control bg-background px-3 text-sm font-normal">
              {YOUTUBE_PRIVACY.map((p) => <option key={p} value={p}>{PRIVACY_LABEL[p]}</option>)}
            </select>
          </label>
          <MadeForKids value={ytKids} onChange={setYtKids} />
          <div className={field}>
            <label htmlFor="ed-yt-tags" className={label}>Tags <span className="font-normal text-muted-foreground">(separated by commas)</span></label>
            <Input id="ed-yt-tags" value={ytTags} onChange={(e) => setYtTags(e.target.value)} className="h-11" />
          </div>
          <p className="text-xs text-muted-foreground">{yt?.short ? "Goes out as a Short." : "Goes out as a normal video."} The video itself can&rsquo;t be changed here: make a new post to use another one.</p>
        </>
      )}
      {ch !== "PINTEREST_PIN" && ch !== "THREADS_POST" && ch !== "YOUTUBE_VIDEO" && (
        <div className={field}>
          <label htmlFor="ed-hook" className={label}>Hook <span className="font-normal text-muted-foreground">(the line that stops the scroll)</span></label>
          <Input id="ed-hook" value={hook} onChange={(e) => setHook(e.target.value)} className="h-11" />
        </div>
      )}
      <div className={field}>
        <span className="flex justify-between"><label htmlFor="ed-caption" className={label}>{ch === "PINTEREST_PIN" || ch === "YOUTUBE_VIDEO" ? "Description" : "Caption"}</label>{count(postLength, captionMax)}</span>
        <Textarea id="ed-caption" ref={captionRef} value={caption} onChange={(e) => setCaption(e.target.value)} rows={8} aria-invalid={!caption.trim() && Boolean(error)} />
      </div>
      <div className={field}>
        <span className="flex justify-between"><label htmlFor="ed-tags" className={label}>Hashtags <span className="font-normal text-muted-foreground">(separate with spaces, {tagLimit.max} at most{tagLimit.over === "blocker" ? ", with the caption’s" : ""})</span></label>{count(tagCount, tagLimit.max)}</span>
        <Input id="ed-tags" value={hashtags} onChange={(e) => setHashtags(e.target.value)} className="h-11" placeholder="#boismassif #artdevivre" />
      </div>
      {ch === "INSTAGRAM_CAROUSEL" && (
        <div className={field}>
          <label htmlFor="ed-slides" className={label}>Slides <span className="font-normal text-muted-foreground">(one per line)</span></label>
          <Textarea id="ed-slides" value={slides} onChange={(e) => setSlides(e.target.value)} rows={6} />
        </div>
      )}
      {ch === "INSTAGRAM_REEL" && (
        <div className={field}>
          <label htmlFor="ed-script" className={label}>Script <span className="font-normal text-muted-foreground">(one beat per line)</span></label>
          <Textarea id="ed-script" value={script} onChange={(e) => setScript(e.target.value)} rows={6} />
        </div>
      )}
      {/* On the full page, only where the channel sends alt text (CHANNEL_SPEC); the drawer's form keeps its own rule. */}
      {(editsPictures ? CHANNEL_SPEC[ch as SpecChannel]?.altText !== "none" : ch !== "THREADS_POST" && ch !== "YOUTUBE_VIDEO") && (
        <div className={field}>
          <label htmlFor="ed-alt" className={label}>Image description <span className="font-normal text-muted-foreground">(alt text)</span></label>
          <Textarea id="ed-alt" value={altText} onChange={(e) => setAltText(e.target.value)} rows={2} />
        </div>
      )}
      </div>
      {preview && <div className={cn("min-w-0 lg:sticky lg:top-4", page && "rounded-card border border-card-line bg-surface-canvas p-3 sm:p-4")}>{preview(posted, { baseVersion, ...(typeDirty ? { channel: ch } : {}), body: { ...body, hashtags: asTags(body.hashtags), photoKeys, ...(videoKey ? { videoKey } : {}), ...(youtube ? { youtube } : {}) } })}</div>}
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
      <div className={cn("flex flex-wrap items-center gap-2", page && "sticky bottom-0 z-10 -mx-4 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6", page && "pr-[max(1rem,var(--assistant-fab-w,0px))] sm:pr-[max(1.5rem,var(--assistant-fab-w,0px))]")}>
        <Button type="submit" className={cn(page && "min-h-11")} disabled={pending || uploading || !dirty}>{pending ? "Saving…" : `Save as v${baseVersion + 1}`}</Button>
        <Button
          type="button"
          variant="ghost"
          className={cn(page && "min-h-11")}
          disabled={pending}
          onClick={() => (dirty && !discarding ? setDiscarding(true) : onCancel())}
        >
          {discarding ? "Discard changes" : "Cancel"}
        </Button>
        {discarding && <span className="text-xs text-muted-foreground">Click again to throw away your edits.</span>}
        {page && !discarding && <span className="text-xs text-muted-foreground">Saving makes v{baseVersion + 1}: it needs a fresh approval.</span>}
      </div>
      <p className="text-xs text-muted-foreground">Someone else with approval rights signs off your version.</p>
    </form>
  );
}

/** A save that failed on the full page. A 409 (someone saved a newer version first) says the typed text is still here. */
export function pageSaveError(err: unknown): string {
  const msg = errorMessage(err);
  return err instanceof ApiError && err.status === 409 ? `${msg} Your text is still here.` : msg;
}
