"use client";

import { useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { errorMessage, request } from "@/components/settings/api";
import { useUnsavedGuard } from "@/components/context/unsaved";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CAPTION_LIMITS, captionMaxFor, YOUTUBE_LIMITS, YOUTUBE_PRIVACY, type YouTubePrivacy } from "@/shared";
import { MadeForKids, PRIVACY_LABEL, tagList } from "@/components/workspace/youtube-post-fields";
import type { ContentItem } from "@/components/workspace/content-panels";

type Body = NonNullable<ContentItem["latest"]>["body"];
const EMPTY: Body = { hook: "", caption: "", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" };
const HASHTAGS_MAX = CAPTION_LIMITS.hashtagsMax;
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

/**
 * Edit the draft by hand. Saving makes a new version that goes back to the Quality check;
 * any approval of the old version stops holding, and the editor can't approve their own version.
 */
export function DraftEditor(props: { url: string; item: ContentItem; onSaved: () => void; onCancel: () => void }) {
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

function TextDraftEditor({ url, item, onSaved, onCancel }: { url: string; item: ContentItem; onSaved: () => void; onCancel: () => void }) {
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

  const ch = item.channel;
  // Limits shared with server/content/rules.ts, New post and the publish check (Pinterest's is checked in rules only).
  const captionMax = captionMaxFor(ch);
  const body: Body = {
    hook,
    caption,
    hashtags: hashtags.split(/[\s,]+/).filter(Boolean),
    slides: lines(slides),
    script: lines(script),
    pinTitle,
    altText,
    // Only a pin has one; "" tells the server to take it off.
    ...(ch === "PINTEREST_PIN" ? { pinLink: pinLink.trim() } : {}),
  };
  const youtube = ch === "YOUTUBE_VIDEO" ? { title: ytTitle, privacy: ytPrivacy, ...(ytKids === null ? {} : { madeForKids: ytKids }), tags: tagList(ytTags) } : null;
  // Hashtags are added under the caption when it posts (server/services/publishing.ts postText), so they count too.
  const tagText = body.hashtags.map((h) => `#${h.replace(/^#*/, "")}`).join(" ");
  const postLength = caption.trim().length + (tagText ? tagText.length + 2 : 0);
  const ytDirty = !!youtube && JSON.stringify(youtube) !== JSON.stringify({ title: yt?.title ?? "", privacy: yt?.privacy ?? "public", ...(yt?.madeForKids === undefined ? {} : { madeForKids: yt.madeForKids }), tags: yt?.tags ?? [] });
  // Only the fields this form edits, read back the way the form reads them: the saved draft also holds pictures,
  // products and claims to confirm, which this form doesn't edit and which must not make an untouched draft "unsaved".
  const startBody: Body = {
    hook: start.hook ?? "",
    caption: start.caption ?? "",
    hashtags: (start.hashtags ?? []).join(" ").split(/[\s,]+/).filter(Boolean),
    slides: lines((start.slides ?? []).join("\n")),
    script: lines((start.script ?? []).join("\n")),
    pinTitle: start.pinTitle ?? "",
    altText: start.altText ?? "",
    ...(ch === "PINTEREST_PIN" ? { pinLink: (start.pinLink ?? "").trim() } : {}),
  };
  const dirty = ytDirty || JSON.stringify(body) !== JSON.stringify(startBody);

  // Leaving the page with unsaved text asks first; the unsaved-changes bar can save it or close the editor.
  useUnsavedGuard(dirty, { label: "this draft", save: submit, discard: onCancel });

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
    // Instagram allows 5; elsewhere more is only a warning (server/content/rules.ts), shown by the counter turning red.
    if (ch.startsWith("INSTAGRAM") && body.hashtags.length > HASHTAGS_MAX) {
      setError(`Instagram allows ${HASHTAGS_MAX} hashtags at most.`);
      return false;
    }
    setPending(true);
    setError(null);
    try {
      // A draft that names no pictures yet (the first one written here, or an older one) names none from now on: only
      // the approved version's pictures can be published, and pictures are added to it as a new draft.
      const pictures = item.latest?.body.photoKeys === undefined ? { photoKeys: [] } : {};
      await request(url, { method: "POST", body: JSON.stringify({ action: "edit", version: baseVersion, body: { ...body, ...pictures, ...(youtube ? { youtube } : {}) } }) });
      onSaved();
      return true;
    } catch (err) {
      setError(errorMessage(err));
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
    <form onSubmit={save} className="mt-3 flex flex-col gap-4" aria-label="Edit draft">
      {(item.status === "AWAITING_APPROVAL" || item.status === "APPROVED") && (
        <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          Saving makes v{baseVersion + 1}. It goes back to the quality check and needs a fresh approval.
        </p>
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
            <select value={ytPrivacy} onChange={(e) => setYtPrivacy(e.target.value as YouTubePrivacy)} className="h-11 rounded-md border border-input bg-background px-3 text-sm font-normal">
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
        <span className="flex justify-between"><label htmlFor="ed-tags" className={label}>Hashtags <span className="font-normal text-muted-foreground">(separate with spaces, {HASHTAGS_MAX} at most)</span></label>{count(body.hashtags.length, HASHTAGS_MAX)}</span>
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
      {ch !== "THREADS_POST" && ch !== "YOUTUBE_VIDEO" && (
        <div className={field}>
          <label htmlFor="ed-alt" className={label}>Image description <span className="font-normal text-muted-foreground">(alt text)</span></label>
          <Textarea id="ed-alt" value={altText} onChange={(e) => setAltText(e.target.value)} rows={2} />
        </div>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending || !dirty}>{pending ? "Saving…" : `Save as v${baseVersion + 1}`}</Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => (dirty && !discarding ? setDiscarding(true) : onCancel())}
        >
          {discarding ? "Discard changes" : "Cancel"}
        </Button>
        {discarding && <span className="text-xs text-muted-foreground">Click again to throw away your edits.</span>}
      </div>
      <p className="text-xs text-muted-foreground">Someone else with approval rights signs off your version.</p>
    </form>
  );
}
