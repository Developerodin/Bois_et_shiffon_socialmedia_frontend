"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { EDITOR_BAR, EDITOR_FIELDS, EDITOR_GRID, EDITOR_PREVIEW, EDITOR_SECTION } from "@/components/calendar/calendar-skeletons";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { useBarHeightVar } from "@/components/shell/use-bar-height-var";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CHANNEL_SPEC, countedHashtags, counterMaxFor, hashtagLimitFor, isReelChannel, pinTitleOf, postedLength, postText, premiumNote, type SpecChannel, YOUTUBE_LIMITS, YOUTUBE_PRIVACY, youtubeProblem, type YouTubePrivacy } from "@/shared";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { ClipPreview, ClipUpload, MadeForKids, PRIVACY_LABEL, reelUploadText, tagList } from "@/components/workspace/youtube-post-fields";
import { isStoryChannel, TYPE_NAME } from "@/lib/post-card";
import type { ContentItem } from "@/components/workspace/content-panels";
import type { Posted } from "@/components/workspace/post-review/draft-section";
import { ProductPicker, type PickedProduct } from "@/components/workflow/product-picker";
import { brandBase } from "@/lib/tasks-api";
import { READ_ONCE, STOP_GONE } from "@/components/shell/brand-zone";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { AlsoOnChannel } from "@/components/workspace/post-editor/also-on-channel";
import { MediaManager, picturesProblem, pictureSpec, notesAfter, type PictureOp } from "@/components/workspace/post-editor/media-manager";

type Body = NonNullable<ContentItem["latest"]>["body"];
// false, not null, where nothing is known: null reads as "no answer yet" and useJob would ask again every few seconds.
const pickPremium = (d: { x?: { premium: boolean | null } }) => d.x?.premium ?? false;
const pickFacebookReels = (d: { facebookReels?: boolean }) => d.facebookReels === true;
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
 * any approval of the old version stops holding.
 */
export function DraftEditor(props: EditorProps) {
  // A story's frames are made on the phone; the web shows them read-only.
  if (isStoryChannel(props.item.channel)) {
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

export type EditorView = "edit" | "preview";
type EditorProps = {
  url: string;
  item: ContentItem;
  onSaved: () => void;
  onCancel: () => void;
  /**
   * The full-page editor (/calendar/<post>/edit): the fields in sections beside `preview`, the save bar sticky at the
   * bottom with what saving means, and a 409 says the text stays. Without it, the drawer's form as before.
   */
  page?: boolean;
  /** The post as it would go out with the text typed so far (postText, the publisher's own join), shown beside the fields. */
  preview?: (posted: Posted, draft: UnsavedDraft) => ReactNode;
  /** The full page: who can approve the version this save makes (ownApprovalText), and what stands above the fields. */
  approvalNote?: string;
  above?: ReactNode;
  /** The full page where it is too narrow for both: which of the fields and the preview shows. The other stays mounted, so nothing typed is lost. `onEdit`: a problem with a field shows the fields. */
  view?: EditorView;
  onEdit?: () => void;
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

type CreativeField = "hook" | "slides" | "script";
/**
 * The creative fields the form has for a channel, split by whether the channel posts them (CHANNEL_SPEC notPosted): the
 * ones it doesn't are notes for the team. A Pin shows no hook: it counts there only as the title of a Pin without one.
 */
export function creativeFields(channel: string): { posted: CreativeField[]; notes: CreativeField[] } {
  const has: Record<CreativeField, boolean> = {
    hook: !["PINTEREST_PIN", "THREADS_POST", "YOUTUBE_VIDEO"].includes(channel),
    slides: channel === "INSTAGRAM_CAROUSEL",
    script: isReelChannel(channel),
  };
  const unposted: readonly string[] = CHANNEL_SPEC[channel as SpecChannel]?.notPosted ?? [];
  const fields = (Object.keys(has) as CreativeField[]).filter((f) => has[f]);
  return { posted: fields.filter((f) => !unposted.includes(f)), notes: fields.filter((f) => unposted.includes(f)) };
}

/** What stops the full page's save, with the field to fix. */
type Problem = { field: keyof typeof FIELD; text: string };
/** Where focus goes for each. */
const FIELD = { caption: "#ed-caption", tags: "#ed-tags", media: "#ed-media-h", ytTitle: "#ed-yt-title", ytKids: '[name="yt-kids"]', ytTags: "#ed-yt-tags" } as const;

/** Why YouTube would refuse this (the server's own check, youtubeProblem), and the field it is about: each is tried with the others in order. */
function youtubeFieldProblem(y: { title: string; privacy: YouTubePrivacy; madeForKids?: boolean; tags: string[] }, description: string): Problem | null {
  const fine = { title: "a", description: "a", privacy: "public", madeForKids: false, tags: [] as string[] };
  const of = (field: Problem["field"], part: Partial<typeof fine> | { madeForKids: undefined }) => {
    const text = youtubeProblem({ ...fine, ...part });
    return text ? { field, text } : null;
  };
  return of("ytTitle", { title: y.title }) ?? of("caption", { description }) ?? (y.madeForKids === undefined ? of("ytKids", { madeForKids: undefined }) : null) ?? of("ytTags", { tags: y.tags });
}

/** "The video and the script stay on v3.": what the chosen type doesn't have comes off the new version only. */
const staysOn = (parts: string[], version: number) =>
  parts.length ? `The ${parts.join(" and the ")} ${parts.length > 1 || parts[0] === "slides" ? "stay" : "stays"} on v${version}.` : null;

function TextDraftEditor({ url, item, onSaved, onCancel, page = false, preview, library, approvalNote, above, view = "edit", onEdit }: EditorProps) {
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
  // The post's type (Instagram: post, carousel, reel; Facebook: post, reel): the form follows the chosen one; sent as `channel` only when it
  // changed. Fixed when the editor opens, as the version is.
  const [savedType] = useState(item.channel);
  const [types] = useState(() => (page && library && item.changeTypes?.length ? Object.keys(TYPE_NAME).filter((c) => c === item.channel || item.changeTypes!.includes(c)) : []));
  const [ch, setType] = useState(savedType);
  const typeDirty = ch !== savedType;
  const [typeNote, setTypeNote] = useState("");
  // A video chosen here, for a post becoming a reel or instead of a saved reel's own.
  const [clip, setClip] = useState<{ key: string; previewUrl: string; title: string } | null>(null);
  const [replacing, setReplacing] = useState(false);
  // A saved reel's own video, to see what is being edited: the post view's signed link (undefined: not read yet).
  const ownVideo = types.length > 0 && isReelChannel(savedType) && typeof (item.latest?.body as { videoKey?: unknown } | undefined)?.videoKey === "string";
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
    if (op.kind === "add" && op.photos) setAddedLinks((links) => ({ ...links, ...Object.fromEntries(op.photos!.map((p) => [p.key, p.smallUrl ?? p.url])) }));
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
  const captionRef = useRef<HTMLTextAreaElement>(null);

  // The channel's hashtag limit (CHANNEL_SPEC): Instagram refuses past it, elsewhere the counter only turns red.
  const tagLimit = hashtagLimitFor(ch);
  const body: Body = {
    hook,
    caption,
    hashtags: hashtags.split(/[\s,]+/).filter(Boolean),
    // Changed to a type without them, the slides and the script come off the new version (the old one keeps them).
    slides: typeDirty && ch !== "INSTAGRAM_CAROUSEL" ? [] : slideLines(slides, ch),
    script: typeDirty && !isReelChannel(ch) ? [] : lines(script),
    pinTitle,
    altText,
    // Only a pin has one; "" tells the server to take it off.
    ...(ch === "PINTEREST_PIN" ? { pinLink: pinLink.trim() } : {}),
  };
  const youtube = ch === "YOUTUBE_VIDEO" ? { title: ytTitle, privacy: ytPrivacy, ...(ytKids === null ? {} : { madeForKids: ytKids }), tags: tagList(ytTags) } : null;
  // Hashtags are added under the caption when it posts (server/services/publishing.ts postText), so they count too.
  const tagText = body.hashtags.map((h) => `#${h.replace(/^#*/, "")}`).join(" ");
  const postLength = postedLength(ch, tagText ? `${caption.trim()}\n\n${tagText}` : caption.trim());
  // Limits shared with server/content/rules.ts, New post and the publish check (Pinterest's is checked in rules only).
  // The post view the drawer reads too: only an X post asks whether its account has X Premium.
  const { data: hasPremium } = useJob(url, { pick: pickPremium, intervals: JOB_INTERVALS.publishing, done: READ_ONCE, stopOn: STOP_GONE, off: ch !== "X_POST" });
  // The same answer says whether Facebook Reels are on: a Facebook Reel's video limits are Facebook's then.
  const { data: facebookReels } = useJob(url, { pick: pickFacebookReels, intervals: JOB_INTERVALS.publishing, done: READ_ONCE, stopOn: STOP_GONE, off: ch !== "FACEBOOK_REEL" });
  const captionMax = counterMaxFor(ch, postLength, hasPremium);
  const premium = premiumNote(ch, postLength, hasPremium);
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
  const newVideo = isReelChannel(ch) ? clip?.key : undefined;
  const videoKey = newVideo ?? (typeDirty ? undefined : typeof savedVideo === "string" ? savedVideo : undefined);
  // Only for a new type or a picture added: an older draft with too many still saves its text, as the server takes it.
  const tooMany = types.length > 0 && (typeDirty || photoKeys.some((k) => !hadKeys.includes(k))) && spec && photoKeys.length > spec.max ? (spec.max === 1 ? "An Instagram post takes 1 picture." : `An Instagram carousel takes ${spec.max} pictures at most.`) : null;
  const mediaProblem = tooMany ?? (editsPictures ? picturesProblem(ch, photoKeys, hadKeys) : null);
  // What the chosen type doesn't have: what is saved stays on the old version; what was only typed here goes.
  const slidesTyped = slides.trim() !== (start.slides ?? []).join("\n").trim();
  const scriptTyped = script.trim() !== (start.script ?? []).join("\n").trim();
  const leaves = {
    video: typeDirty && isReelChannel(savedType) && !!savedVideo,
    script: typeDirty && !isReelChannel(ch) && isReelChannel(savedType) && !!start.script?.length,
    slides: typeDirty && ch !== "INSTAGRAM_CAROUSEL" && savedType === "INSTAGRAM_CAROUSEL" && !!start.slides?.some((s) => s.trim()),
  };
  const lost = [...(typeDirty && !isReelChannel(ch) && scriptTyped && script.trim() ? ["script"] : []), ...(typeDirty && ch !== "INSTAGRAM_CAROUSEL" && slidesTyped && slides.trim() ? ["slides"] : []), ...(!isReelChannel(ch) && clip ? ["video"] : [])];
  const leavesText = [staysOn((["video", "script", "slides"] as const).filter((k) => leaves[k]), baseVersion), lost.length ? `The ${lost.join(" and the ")} you added here won’t be saved with this type.` : null].filter(Boolean).join(" ");
  const dirty = !saved && (typeDirty || !!newVideo || ytDirty || picturesDirty || productsDirty || JSON.stringify(body) !== JSON.stringify(startBody));

  // The first Cancel arms "Discard changes" for the edits as they are then: any later edit disarms it, so it asks again.
  const edits = JSON.stringify([ch, hook, caption, hashtags, slides, script, pinTitle, altText, pinLink, photoKeys, clip?.key, products.map((p) => p.id), ytTitle, ytPrivacy, ytKids, ytTags]);
  const [armedFor, setArmedFor] = useState<string | null>(null);
  if (armedFor !== null && armedFor !== edits) setArmedFor(null);
  const discarding = armedFor === edits;

  // Leaving the page with unsaved text asks first; the unsaved-changes bar can save it or close the editor. The full page
  // says so in its own save bar, so the shell's stays away there.
  useUnsavedGuard(dirty, { label: "this draft", save: submit, discard: onCancel, bar: !page });
  // The publisher's text (shared postText) for the preview, with the hashtags as the counter above counts them.
  const posted: Posted = {
    text: postText({ ...start, caption, hashtags: asTags(body.hashtags) }),
    ...(ch === "PINTEREST_PIN" ? { title: pinTitleOf({ pinTitle: pinTitle.trim(), hook: start.hook?.trim() }, item.title), link: pinLink.trim() || null } : {}),
  };

  // The full page: what stops the save, shown beside its field and in the save bar once a save was tried, until it is fixed.
  const problem: Problem | null = !caption.trim()
    ? { field: "caption", text: "Write a caption first." }
    : tagLimit.over === "blocker" && tagCount > tagLimit.max
      ? { field: "tags", text: `Instagram allows ${tagLimit.max} hashtags at most.` }
      : mediaProblem
        ? { field: "media", text: mediaProblem }
        : youtube && page
          ? youtubeFieldProblem(youtube, posted.text)
          : null;
  const [tried, setTried] = useState(false);
  const shownProblem = tried ? problem : null;
  // A new object each time, so pressing Save again goes to the field again.
  const [aim, setAim] = useState<Problem | null>(null);
  useEffect(() => {
    const el = aim && document.querySelector<HTMLElement>(FIELD[aim.field]);
    el?.focus({ preventScroll: true });
    // The middle of the page is clear of the header and the save bar, whatever their height.
    el?.scrollIntoView?.({ block: "center" });
  }, [aim]);
  const barRef = useRef<HTMLDivElement>(null);
  useBarHeightVar("--ed-bar-h", barRef, page);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    await submit();
  }

  /** Checks and saves the form; false when it didn't save (the form shows why). The bar's Save calls this too. */
  async function submit(): Promise<boolean> {
    setArmedFor(null);
    if (problem) {
      if (page) {
        setTried(true);
        setError(null);
        onEdit?.();
        setAim({ ...problem });
      } else {
        setError(problem.text);
        if (problem.field === "caption") captionRef.current?.focus();
      }
      return false;
    }
    setTried(false);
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

  // Ctrl+S or Cmd+S on the full page: the save bar's Save, when it would work, and never the browser's "Save page as".
  useEffect(() => {
    if (!page) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      // Behind an open dialog (Radix turns the page's pointer events off) the draft isn't what is being worked on.
      if (!e.repeat && dirty && !pending && !uploading && document.body.style.pointerEvents !== "none") void submit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const field = "flex flex-col gap-1.5";
  const label = "text-sm font-medium";
  const count = (n: number, max: number, noted = false) => (
    <span className={cn("text-xs tabular-nums", n > max && !noted ? "text-destructive" : "text-muted-foreground")}>
      {n}/{max}
    </span>
  );

  // Beside the field on the full page, named by it (aria-describedby) and marked invalid.
  const errId = (f: Problem["field"]) => `ed-${f}-err`;
  const invalid = (f: Problem["field"]) => (shownProblem?.field === f ? { "aria-invalid": true, "aria-describedby": errId(f) } : {});
  const fieldError = (f: Problem["field"]) => shownProblem?.field === f && <p id={errId(f)} className="text-xs text-destructive">{shownProblem.text}</p>;
  const working = pending || uploading;

  const typeBlock = types.length > 0 && (
    <section aria-labelledby="ed-type-h" className="flex flex-col gap-2">
      <h3 id="ed-type-h" className="text-sm font-medium">Type</h3>
      <SegmentedRadios label="Type" name="ed-type" value={ch} onChange={chooseType} options={types.map((value) => ({ value, label: TYPE_NAME[value]! }))} disabled={working} />
      {/* Always there, so the first change is read out too. */}
      <p role="status" className={typeNote ? "text-xs text-muted-foreground" : "sr-only"}>{typeNote}</p>
      {leavesText && <p className="text-xs text-muted-foreground">{leavesText}</p>}
    </section>
  );
  const channelBlock = page && library && <AlsoOnChannel url={url} item={item} waits={dirty || working} />;
  const videoBlock = types.length > 0 && isReelChannel(ch) && (
    <section aria-labelledby="ed-video-h" className="flex flex-col gap-2 text-sm">
      <h3 id="ed-video-h" className="font-medium">Video</h3>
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
          <ClipUpload base={brandBase(library!.workspaceId, library!.brandId)} kind="reel" help={`${reelUploadText(ch, facebookReels === true)}.`} onClip={(c) => setClip({ key: c.key!, previewUrl: c.previewUrl, title: c.title })} onBusy={setUploading} />
        </>
      )}
      {photoKeys.length > 0 && <p className="text-xs text-muted-foreground">Your pictures aren&rsquo;t posted with a reel. The first one is its cover in the calendar.</p>}
    </section>
  );
  const mediaBlock = editsPictures && library && (
    <MediaManager
      most={growsToCarousel ? CHANNEL_SPEC.INSTAGRAM_CAROUSEL.media.max : undefined}
      describedBy={tooMany || shownProblem?.field === "media" ? errId("media") : undefined}
      note={
        tooMany ? (
          <div className="flex flex-wrap items-center gap-2">
            <p id={errId("media")} className="text-xs text-destructive">{tooMany}</p>
            {ch === "INSTAGRAM_POST" && (
              <Button type="button" variant="outline" size="sm" onClick={() => { setBeforeCover(photoKeys); setPhotoKeys(photoKeys.slice(0, 1)); focusType(); }}>Keep only the cover</Button>
            )}
          </div>
        ) : shownProblem?.field === "media" ? (
          fieldError("media")
        ) : ch === "INSTAGRAM_CAROUSEL" && photoKeys.length === 1 && types.includes("INSTAGRAM_POST") ? (
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => { chooseType("INSTAGRAM_POST"); focusType(); }}>Make it a post</Button>
        ) : growsToCarousel && photoKeys.length === 1 ? (
          <p className="text-xs text-muted-foreground">Add another picture to make it a carousel.</p>
        ) : null
      }
      channel={ch} keys={photoKeys} previews={{ ...addedLinks, ...Object.fromEntries(hadKeys.map((k, n) => [k, item.latest?.photoUrls?.[n] ?? ""]).filter(([, u]) => u)) }} onChange={changePictures} workspaceId={library.workspaceId} brandId={library.brandId} />
  );
  const pinFields = ch === "PINTEREST_PIN" && (
    <>
      <div className={field}>
        <span className="flex justify-between"><label htmlFor="ed-pin" className={label}>Pin title</label>{count(pinTitle.length, 100)}</span>
        <Input id="ed-pin" value={pinTitle} onChange={(e) => setPinTitle(e.target.value)} className="h-11" aria-describedby={page && !pinTitle.trim() ? "ed-pin-empty" : undefined} />
        {page && !pinTitle.trim() && <p id="ed-pin-empty" className="text-xs text-muted-foreground">Without a title, the pin goes out as &ldquo;{posted.title}&rdquo;.</p>}
      </div>
      <div className={field}>
        <label htmlFor="ed-pin-link" className={label}>Link <span className="font-normal text-muted-foreground">(where the pin leads)</span></label>
        <Input id="ed-pin-link" type="url" inputMode="url" placeholder="https://" value={pinLink} onChange={(e) => setPinLink(e.target.value)} className="h-11" />
        <p className="text-xs text-muted-foreground">Leave empty to lead to the brand&rsquo;s website.</p>
      </div>
    </>
  );
  const ytFields = ch === "YOUTUBE_VIDEO" && (
    <>
      <div className={field}>
        <span className="flex justify-between"><label htmlFor="ed-yt-title" className={label}>Video title</label>{count(ytTitle.trim().length, YOUTUBE_LIMITS.titleMax)}</span>
        <Input id="ed-yt-title" value={ytTitle} onChange={(e) => setYtTitle(e.target.value)} className="h-11" {...invalid("ytTitle")} />
        {fieldError("ytTitle")}
      </div>
      <label className={cn(field, label)}>
        Who can watch it
        <select value={ytPrivacy} onChange={(e) => setYtPrivacy(e.target.value as YouTubePrivacy)} className="h-11 rounded-control border border-control bg-background px-3 text-sm font-normal">
          {YOUTUBE_PRIVACY.map((p) => <option key={p} value={p}>{PRIVACY_LABEL[p]}</option>)}
        </select>
      </label>
      <div className={field}>
        <MadeForKids value={ytKids} onChange={setYtKids} describedBy={shownProblem?.field === "ytKids" ? errId("ytKids") : undefined} />
        {fieldError("ytKids")}
      </div>
      <div className={field}>
        <label htmlFor="ed-yt-tags" className={label}>Tags <span className="font-normal text-muted-foreground">(separated by commas)</span></label>
        <Input id="ed-yt-tags" value={ytTags} onChange={(e) => setYtTags(e.target.value)} className="h-11" {...invalid("ytTags")} />
        {fieldError("ytTags")}
      </div>
    </>
  );
  const ytVideo = ch === "YOUTUBE_VIDEO" && (
    <p className="text-xs text-muted-foreground">{yt?.short ? "Goes out as a Short." : "Goes out as a normal video."} The video itself can&rsquo;t be changed here: make a new post to use another one.</p>
  );
  const captionField = (
    <div className={field}>
      <span className="flex justify-between"><label htmlFor="ed-caption" className={label}>{ch === "PINTEREST_PIN" || ch === "YOUTUBE_VIDEO" ? "Description" : "Caption"}</label>{count(postLength, captionMax, !!premium)}</span>
      <Textarea id="ed-caption" ref={captionRef} value={caption} onChange={(e) => setCaption(e.target.value)} rows={8} aria-describedby={premium ? "ed-premium" : undefined} {...(page ? invalid("caption") : { "aria-invalid": !caption.trim() && Boolean(error) })} />
      {/* Always there, so a screen reader hears the note once, as the text passes 280. */}
      <p id="ed-premium" aria-live="polite" className={premium ? "text-xs text-warning-ink" : "sr-only"}>{premium}</p>
      {fieldError("caption")}
    </div>
  );
  const tagsField = (
    <div className={field}>
      <span className="flex justify-between"><label htmlFor="ed-tags" className={label}>Hashtags <span className="font-normal text-muted-foreground">(separate with spaces, {tagLimit.max} at most{tagLimit.over === "blocker" ? ", with the caption’s" : ""})</span></label>{count(tagCount, tagLimit.max)}</span>
      <Input id="ed-tags" value={hashtags} onChange={(e) => setHashtags(e.target.value)} className="h-11" placeholder="#boismassif #artdevivre" {...invalid("tags")} />
      {fieldError("tags")}
    </div>
  );
  const creative: Record<CreativeField, ReactNode> = {
    hook: (
      <div key="hook" className={field}>
        <label htmlFor="ed-hook" className={label}>Hook <span className="font-normal text-muted-foreground">(the line that stops the scroll)</span></label>
        <Input id="ed-hook" value={hook} onChange={(e) => setHook(e.target.value)} className="h-11" />
      </div>
    ),
    slides: (
      <div key="slides" className={field}>
        <label htmlFor="ed-slides" className={label}>Slides <span className="font-normal text-muted-foreground">({page ? "one line per picture, in their order" : "one per line"})</span></label>
        <Textarea id="ed-slides" value={slides} onChange={(e) => setSlides(e.target.value)} rows={6} />
      </div>
    ),
    script: (
      <div key="script" className={field}>
        <label htmlFor="ed-script" className={label}>Script <span className="font-normal text-muted-foreground">(one beat per line)</span></label>
        <Textarea id="ed-script" value={script} onChange={(e) => setScript(e.target.value)} rows={6} />
      </div>
    ),
  };
  const { posted: postedFields, notes } = creativeFields(ch);
  // On the full page, only where the channel sends alt text (CHANNEL_SPEC); the drawer's form keeps its own rule.
  const altField = (editsPictures ? CHANNEL_SPEC[ch as SpecChannel]?.altText !== "none" : ch !== "THREADS_POST" && ch !== "YOUTUBE_VIDEO") && (
    <div className={field}>
      <label htmlFor="ed-alt" className={label}>Image description <span className="font-normal text-muted-foreground">(alt text)</span></label>
      <Textarea id="ed-alt" value={altText} onChange={(e) => setAltText(e.target.value)} rows={2} />
    </div>
  );
  const cancel = () => (dirty && !discarding ? setArmedFor(edits) : onCancel());

  if (!page) {
    const has = (f: CreativeField) => (postedFields.includes(f) || notes.includes(f)) && creative[f];
    return (
      <form onSubmit={save} className="post-fields mt-3 flex flex-col gap-4" aria-label="Edit draft">
        {(item.status === "AWAITING_APPROVAL" || item.status === "APPROVED") && (
          <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
            Saving makes v{baseVersion + 1}, which needs a fresh approval.
          </p>
        )}
        {pinFields}
        {ytFields}
        {ytVideo}
        {has("hook")}
        {captionField}
        {tagsField}
        {has("slides")}
        {has("script")}
        {altField}
        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={working || !dirty}>{pending ? "Saving…" : `Save as v${baseVersion + 1}`}</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={cancel}>{discarding ? "Discard changes" : "Cancel"}</Button>
          {discarding && <span className="text-xs text-muted-foreground">Click again to throw away your edits.</span>}
        </div>
        <p className="text-xs text-muted-foreground">Someone with approval rights approves your version before it goes out.</p>
      </form>
    );
  }

  const section = (id: string, title: ReactNode, children: ReactNode) => (
    <section aria-labelledby={id} className={EDITOR_SECTION}>
      <h2 id={id} className="text-sm font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
  const said = error ?? shownProblem?.text;
  return (
    <form onSubmit={save} className="post-fields flex flex-col gap-4" aria-label="Edit draft">
      <div className={EDITOR_GRID}>
        {/* A field or button focused by keyboard scrolls clear of the header and the save bar. */}
        <div className={cn("flex min-w-0 flex-col gap-4 [&_:is(textarea,select,button,input:not([type=checkbox]))]:scroll-my-36", view === "preview" && "@max-[724px]/ed:hidden")}>
          {above}
          <div className={EDITOR_FIELDS}>
            {(typeBlock || videoBlock || mediaBlock || ytVideo) && section("ed-format-h", "Format & media", <>{typeBlock}{channelBlock}{videoBlock}{mediaBlock}{ytVideo}</>)}
            {library && section("ed-products-h", <>Products <span className="font-normal">(from your catalogue)</span></>, (
              <ProductPicker base={brandBase(library.workspaceId, library.brandId)} value={products} onChange={(next) => setProducts(next.map((p) => ({ id: p.id, title: p.title, imageUrl: p.imageUrl, sku: p.sku })))} max={POST_PRODUCTS_MAX} fullNote="the most one post links" collapsible />
            ))}
            {section("ed-content-h", "Content", (
              <>
                {pinFields}
                {ytFields}
                {postedFields.map((f) => creative[f])}
                {captionField}
                {tagsField}
                {notes.length > 0 && (
                  <div role="group" aria-labelledby="ed-notes-h" className="flex flex-col gap-4 border-t border-border pt-4">
                    <h3 id="ed-notes-h" className="text-sm font-medium">Notes for the team, not posted</h3>
                    {notes.map((f) => creative[f])}
                  </div>
                )}
              </>
            ))}
            {altField && section("ed-access-h", "Accessibility", altField)}
          </div>
        </div>
        {preview && (
          // Beside the fields it stays in view until they end, and scrolls by itself when it is taller than the room
          // between the header and the save bar. 6.5rem: the top bar, and 1 rem above and below.
          <div className={cn(EDITOR_PREVIEW, view === "edit" && "@max-[724px]/ed:hidden", "@min-[724px]/ed:sticky @min-[724px]/ed:top-[calc(var(--ed-head-h,4.5rem)-0.5rem)] @min-[724px]/ed:max-h-[calc(100dvh-6.5rem-var(--ed-head-h,4.5rem)-var(--ed-bar-h,4.5rem))] @min-[724px]/ed:overflow-y-auto")}>
            {preview(posted, { baseVersion, ...(typeDirty ? { channel: ch } : {}), body: { ...body, hashtags: asTags(body.hashtags), photoKeys, ...(videoKey ? { videoKey } : {}), ...(youtube ? { youtube } : {}) } })}
          </div>
        )}
      </div>
      <div ref={barRef} className={cn(EDITOR_BAR, "flex flex-col gap-2 pr-[max(1rem,var(--assistant-fab-w,0px))] sm:pr-[max(1.5rem,var(--assistant-fab-w,0px))]")}>
        {said && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {said}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex gap-2">
            <Button type="submit" aria-keyshortcuts="Control+S Meta+S" className="min-h-11" disabled={working || !dirty}>{pending ? "Saving…" : `Save as v${baseVersion + 1}`}</Button>
            <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={cancel}>{discarding ? "Discard changes" : "Cancel"}</Button>
          </div>
          <span aria-live="polite" className="text-xs font-medium empty:hidden">
            {dirty && <span className="flex items-center gap-2"><span aria-hidden className="size-2 shrink-0 rounded-full bg-warning" />Unsaved changes</span>}
          </span>
          <span className="text-xs text-muted-foreground">{discarding ? "Click again to throw away your edits." : `Saving makes v${baseVersion + 1}: it needs a fresh approval.${approvalNote ? ` ${approvalNote}` : ""}`}</span>
        </div>
      </div>
    </form>
  );
}

/** A save that failed on the full page. A 409 (someone saved a newer version first) says the typed text is still here. */
export function pageSaveError(err: unknown): string {
  const msg = errorMessage(err);
  return err instanceof ApiError && err.status === 409 ? `${msg} Your text is still here.` : msg;
}
