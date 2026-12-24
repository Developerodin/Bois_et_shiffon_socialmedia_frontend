"use client";

import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Film, LoaderCircle, Upload } from "lucide-react";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { selectClass } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SLOW_MS } from "@/lib/net";
import { putToSlot } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";
import { REEL_LIMITS, YOUTUBE_LIMITS, YOUTUBE_PRIVACY, youtubeProblem, type ReelSummary, type YouTubePrivacy, type YouTubeSettings } from "@/shared";

/** The video a YouTube post uploads, as New post picked it: a Studio reel or a verified video upload. */
export type YouTubeVideoChoice = { kind: "reel" | "upload"; id: string; title: string; previewUrl: string; short: boolean };
export type YouTubeDraft = { video: YouTubeVideoChoice | null; title: string; description: string; privacy: YouTubePrivacy; madeForKids: boolean | null; tags: string };

export const emptyYouTubeDraft = (): YouTubeDraft => ({ video: null, title: "", description: "", privacy: "public", madeForKids: null, tags: "" });
export const PRIVACY_LABEL: Record<YouTubePrivacy, string> = { public: "Public", unlisted: "Unlisted (anyone with the link)", private: "Private" };
/** Tags as typed: comma-separated, trimmed, empty ones dropped. */
export const tagList = (raw: string) => raw.split(",").map((t) => t.trim()).filter(Boolean);

/** What still stops the post (the server's own check, shared/content-limits.ts), or null. */
export function youtubeDraftProblem(d: YouTubeDraft): string | null {
  if (!d.video) return "Choose the video: a Studio reel or a video you upload.";
  return youtubeProblem({ title: d.title, description: d.description, privacy: d.privacy, madeForKids: d.madeForKids ?? undefined, tags: tagList(d.tags) });
}

/** The request body for POST content (the server's YouTubePostInput). */
export function youtubeBody(d: YouTubeDraft) {
  return {
    channel: "YOUTUBE_VIDEO", title: d.title.trim(), description: d.description.trim(), privacy: d.privacy, madeForKids: d.madeForKids, tags: tagList(d.tags),
    source: { kind: d.video!.kind, id: d.video!.id },
  };
}

const CLIP_TYPES = ["video/mp4", "video/quicktime"];
const UPLOAD_FAILED = "Couldn't upload the video. Try again.";
/** "2 GB" and "60 minutes", from the server's own limits (shared/content-limits.ts). */
export const UPLOAD_LIMITS_TEXT = `MP4 or MOV, up to ${YOUTUBE_LIMITS.uploadBytesMax / 1_000_000_000} GB and ${YOUTUBE_LIMITS.uploadSecondsMax / 60} minutes`;

/** A reel's video as Instagram takes it (shared REEL_LIMITS, from Meta's Reel specifications). */
export const REEL_UPLOAD_TEXT = `MP4 or MOV, up to ${REEL_LIMITS.uploadBytesMax / 1_000_000} MB, ${REEL_LIMITS.secondsMin} seconds to ${REEL_LIMITS.secondsMax / 60} minutes, at most ${REEL_LIMITS.widthMax} pixels wide (1080 × 1920 is best)`;
/** What Facebook takes as a Reel (shared facebookReelProblem); the size, the type and the width are the upload's own limits. */
const FACEBOOK_REEL_UPLOAD_TEXT = `MP4 or MOV, up to ${REEL_LIMITS.uploadBytesMax / 1_000_000} MB, 3 to 90 seconds, upright (9:16), at least 540 × 960 and at most ${REEL_LIMITS.widthMax} pixels wide (1080 × 1920 is best)`;
/** The channel's own limits. `facebookReels`: the server says Facebook Reels are on here; without it the text stays as it was. */
export const reelUploadText = (channel: string | undefined, facebookReels: boolean | undefined) => (channel === "FACEBOOK_REEL" && facebookReels ? FACEBOOK_REEL_UPLOAD_TEXT : REEL_UPLOAD_TEXT);
const KIND = {
  youtube: { path: "youtube/uploads", bytesMax: YOUTUBE_LIMITS.uploadBytesMax, tooLarge: "That video is too large (up to 2 GB)." },
  reel: { path: "reels/uploads", bytesMax: REEL_LIMITS.uploadBytesMax, tooLarge: "That video is too large for a reel (up to 300 MB)." },
} as const;

/**
 * One clip on the video upload path (server/youtube/uploads.ts): a slot, the browser's PUT straight to storage, then
 * the server's check (`kind`: YouTube's limits, or Instagram's for a reel). Refused files throw with the server's
 * reason. `key`: where the checked clip is kept (a reel's draft names it). New post's YouTube video and a reel's video
 * both upload this way. The server gives 10 slots an hour per brand, YouTube and reels together, refused files included.
 */
export async function uploadClip(base: string, file: File, rightsConfirmed: boolean, onStep: (step: string) => void, kind: keyof typeof KIND = "youtube") {
  if (!CLIP_TYPES.includes(file.type)) throw new ApiError(400, "Choose an MP4 or MOV video.");
  if (file.size > KIND[kind].bytesMax) throw new ApiError(400, KIND[kind].tooLarge);
  const slot = await request<{ uploadId: string; url: string; headers: Record<string, string> }>(`${base}/${KIND[kind].path}`, {
    method: "POST",
    body: JSON.stringify({ contentType: file.type, bytes: file.size, rightsConfirmed }),
  });
  onStep("Uploading…");
  await putToSlot(slot, file, UPLOAD_FAILED);
  onStep("Checking the video…");
  // The server measures it from its header and copies it on the storage side: quick, but give a large file time.
  const checked = await request<{ status: "VERIFIED"; key?: string; previewUrl: string; short: boolean } | { status: "REJECTED"; reason: string }>(
    `${base}/${KIND[kind].path}/${encodeURIComponent(slot.uploadId)}`,
    { method: "POST", timeoutMs: SLOW_MS },
  );
  if (checked.status !== "VERIFIED") throw new ApiError(400, checked.reason);
  return { uploadId: slot.uploadId, key: checked.key, previewUrl: checked.previewUrl, short: checked.short };
}

export type UploadedClip = { uploadId: string; key?: string; previewUrl: string; short: boolean; title: string };

/**
 * Choosing a clip to upload, in New post's YouTube and reel forms: the rights tick first, then the file, the step while
 * it uploads and is checked, and why it was refused. It only reports the clip (`onClip`): the form merges it, so what
 * was typed meanwhile stays. Leaving the page during an upload asks first. A lost answer means uploading again.
 */
export function ClipUpload({ base, kind, help, onClip, onBusy }: { base: string; kind: keyof typeof KIND; /** Said under the button: what the video must be. */ help: string; onClip: (clip: UploadedClip) => void; onBusy: (busy: boolean) => void }) {
  const [rights, setRights] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  useUnsavedGuard(step !== null, { label: "the video upload", bar: false });

  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    setStep("Uploading…");
    onBusy(true);
    try {
      const up = await uploadClip(base, file, rights, setStep, kind);
      // A reel's draft names its video by this key; a YouTube post by the upload.
      if (kind === "reel" && !up.key) throw new ApiError(0, "The server didn't name the checked video. Reload and try again.");
      onClip({ ...up, title: file.name });
    } catch (e) {
      setError(errorMessage(e, UPLOAD_FAILED));
    } finally {
      setStep(null);
      onBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <label className="flex min-h-11 items-start gap-2">
        <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} disabled={step !== null} className="mt-0.5 size-4 accent-primary" />
        <span>I have the rights to post this video, its music and anyone in it.</span>
      </label>
      <input ref={fileInput} type="file" accept="video/mp4,video/quicktime" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void upload(e.target.files?.[0])} disabled={!rights || step !== null} />
      <Button type="button" size="sm" variant="secondary" disabled={!rights || step !== null} onClick={() => fileInput.current?.click()}>
        {step ? <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <Upload aria-hidden="true" />}
        {step ?? "Choose a video"}
      </Button>
      <p role="status" className="sr-only">{step ?? ""}</p>
      <p className="text-xs text-muted-foreground">{help} Keep this window open while it uploads.</p>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}

/** The chosen clip, small, with its name, a note and "Change video". Codecs aren't checked, so a browser may not play one that posts fine. */
export function ClipPreview({ url, title, note, onChange }: { /** null: it couldn't be signed. */ url: string | null; title: string; note?: ReactNode; onChange: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex items-center gap-3">
      {failed || !url ? (
        <p className="w-32 shrink-0 text-xs text-muted-foreground">Can&rsquo;t preview this video here.</p>
      ) : (
        <video src={url} className="h-24 w-auto max-w-32 rounded-md border border-border bg-black" muted playsInline controls preload="metadata" aria-label={`Preview of ${title}`} onError={() => setFailed(true)} />
      )}
      <div className="flex min-w-0 flex-col items-start gap-1">
        <span className="max-w-full truncate font-medium">{title}</span>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
        <Button type="button" size="sm" variant="ghost" onClick={onChange}>Change video</Button>
      </div>
    </div>
  );
}

/**
 * New post's YouTube fields: the video (a Studio reel when Reels is on, or a video uploaded on YouTube's own path: MP4
 * or MOV, up to 2 GB and 60 minutes, sent straight to storage and measured there), then title, description, who can watch it, the
 * made-for-kids answer YouTube requires, and tags. Whether it is a Short follows from the video (vertical or square,
 * 3 minutes at most), so it is shown, not asked.
 */
export function YouTubePostFields({ base, value, onChange, reelsOn, onBusy }: { base: string; value: YouTubeDraft; onChange: Dispatch<SetStateAction<YouTubeDraft>>; reelsOn: boolean; onBusy: (busy: boolean) => void }) {
  const set = (patch: Partial<YouTubeDraft>) => onChange((d) => ({ ...d, ...patch }));
  const [tab, setTab] = useState<"reel" | "upload">(reelsOn ? "reel" : "upload");
  const [reels, setReels] = useState<ReelSummary[] | null | "failed">(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!reelsOn || tab !== "reel" || reels !== null) return;
    let live = true;
    request<{ reels: ReelSummary[] }>(`${base}/reels`).then(
      (r) => live && setReels(r.reels.filter((x) => x.videoUrl)),
      () => live && setReels("failed"),
    );
    return () => {
      live = false;
    };
  }, [base, reelsOn, tab, reels]);

  const count = (n: number, max: number, id: string) => (
    <span id={id} className={cn("text-xs font-normal tabular-nums", n > max ? "text-destructive" : "text-muted-foreground")}>
      {n}/{max}
    </span>
  );
  const v = value.video;

  return (
    <>
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1.5 font-medium">Video</legend>
        {v ? (
          <ClipPreview url={v.previewUrl} title={v.title} note={v.short ? "Goes out as a Short (vertical, 3 minutes or less)." : "Goes out as a normal video."} onChange={() => set({ video: null })} />
        ) : (
          <>
            {reelsOn && (
              <div role="radiogroup" aria-label="Where the video comes from" className="flex gap-2">
                {(["reel", "upload"] as const).map((t) => (
                  <Button key={t} type="button" size="sm" variant={tab === t ? "secondary" : "ghost"} role="radio" aria-checked={tab === t} disabled={uploading} onClick={() => setTab(t)}>
                    {t === "reel" ? <Film aria-hidden="true" /> : <Upload aria-hidden="true" />}
                    {t === "reel" ? "Studio reel" : "Upload a video"}
                  </Button>
                ))}
              </div>
            )}
            {tab === "reel" && reelsOn ? (
              reels === null ? (
                <p className="text-muted-foreground">Loading your reels…</p>
              ) : reels === "failed" ? (
                <p className="text-destructive">Couldn&rsquo;t load your reels. Upload a video instead, or try again later.</p>
              ) : reels.length === 0 ? (
                <p className="text-muted-foreground">No finished reels yet. Make one in Reels, or upload a video.</p>
              ) : (
                <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto" aria-label="Finished reels">
                  {reels.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-1 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => set({ video: { kind: "reel", id: r.id, title: r.title, previewUrl: r.videoUrl!, short: true }, title: value.title || r.title.slice(0, YOUTUBE_LIMITS.titleMax) })}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage preview */}
                        {r.thumbUrl ? <img src={r.thumbUrl} alt="" className="size-10 shrink-0 rounded object-cover" /> : <Film aria-hidden="true" className="size-5 shrink-0" />}
                        <span className="truncate">{r.title}</span>
                        {r.seconds !== null && <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{Math.round(r.seconds)} s</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <ClipUpload
                base={base}
                kind="youtube"
                help={`${UPLOAD_LIMITS_TEXT}. A vertical or square video of 3 minutes or less goes out as a Short; anything else as a normal video.`}
                onClip={(c) => set({ video: { kind: "upload", id: c.uploadId, title: c.title, previewUrl: c.previewUrl, short: c.short } })}
                onBusy={(b) => {
                  setUploading(b);
                  onBusy(b);
                }}
              />
            )}
          </>
        )}
      </fieldset>

      <div className="flex flex-col gap-1.5 text-sm font-medium">
        <span className="flex justify-between">
          <label htmlFor="yt-title">Title</label>
          {count(value.title.trim().length, YOUTUBE_LIMITS.titleMax, "yt-title-count")}
        </span>
        <Input id="yt-title" value={value.title} onChange={(e) => set({ title: e.target.value })} aria-describedby="yt-title-count" className="h-11" />
      </div>
      <div className="flex flex-col gap-1.5 text-sm font-medium">
        <label htmlFor="yt-description">Description</label>
        <Textarea id="yt-description" value={value.description} onChange={(e) => set({ description: e.target.value })} rows={5} aria-describedby="yt-description-help" />
        <p id="yt-description-help" className="text-xs font-normal text-muted-foreground">Up to 5000 bytes. Links work here.{value.video?.short ? " #Shorts is added if it isn’t there." : ""}</p>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Who can watch it
        <select value={value.privacy} onChange={(e) => set({ privacy: e.target.value as YouTubePrivacy })} className={selectClass}>
          {YOUTUBE_PRIVACY.map((p) => <option key={p} value={p}>{PRIVACY_LABEL[p]}</option>)}
        </select>
      </label>
      <MadeForKids value={value.madeForKids} onChange={(madeForKids) => set({ madeForKids })} />
      <div className="flex flex-col gap-1.5 text-sm font-medium">
        <label htmlFor="yt-tags">
          Tags <span className="font-normal text-muted-foreground">(optional, separated by commas)</span>
        </label>
        <Input id="yt-tags" value={value.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="oak table, furniture care" className="h-11" />
      </div>
    </>
  );
}

/** YouTube requires the answer (COPPA); no default, so nobody says "no" by not looking. */
export function MadeForKids({ value, onChange, describedBy }: { value: boolean | null; onChange: (v: boolean) => void; /** The line that says it must be answered: the choice is then marked invalid. */ describedBy?: string }) {
  return (
    <fieldset aria-describedby={describedBy} className="flex flex-col gap-1 text-sm">
      <legend className="mb-1 font-medium">Is it made for kids?</legend>
      {([[false, "No, it's not made for kids"], [true, "Yes, it's made for kids"]] as const).map(([v, label]) => (
        <label key={String(v)} className="flex min-h-11 items-center gap-2">
          <input type="radio" name="yt-kids" checked={value === v} onChange={() => onChange(v)} aria-describedby={describedBy} className="size-4 accent-primary" />
          {label}
        </label>
      ))}
      <p className="text-xs text-muted-foreground">YouTube requires this. Made for kids turns off comments and personalised ads.</p>
    </fieldset>
  );
}

/** A YouTube post's settings as the approver reads them, above its description (the approval covers them all). */
export function YouTubeSummary({ settings }: { settings: Partial<YouTubeSettings> }) {
  const privacy = settings.privacy && PRIVACY_LABEL[settings.privacy];
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{settings.title || "Untitled video"}</p>
      <p className="text-xs text-muted-foreground">
        {[settings.short ? "Short" : "Video", privacy, settings.madeForKids === undefined ? "Made for kids: not answered" : settings.madeForKids ? "Made for kids" : "Not made for kids"].filter(Boolean).join(" · ")}
      </p>
      {settings.tags && settings.tags.length > 0 && <p className="text-xs text-muted-foreground">Tags: {settings.tags.join(", ")}</p>}
    </div>
  );
}
