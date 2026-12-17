"use client";

import type { Dispatch, SetStateAction } from "react";
import Link from "next/link";
import { Textarea } from "@/components/ui/textarea";
import { ClipPreview, ClipUpload, REEL_UPLOAD_TEXT } from "@/components/workspace/youtube-post-fields";
import { cn } from "@/lib/utils";
import { captionMaxFor, hashtagCount, hashtagLimitFor, REEL_POST_CHANNEL, reelPostProblem } from "@/shared";

/** A reel as New post holds it: the uploaded, checked video (`key` names it to the server), null until added, and its caption. */
export type ReelDraft = { video: { key: string; previewUrl: string; title: string } | null; caption: string; /** Meant for Facebook too, once the app can publish reels there. */ alsoFacebook: boolean };
export const emptyReelDraft = (): ReelDraft => ({ video: null, caption: "", alsoFacebook: false });

/** What still stops the reel (the server's own check, shared/content-limits.ts), or null. */
export const reelDraftProblem = (d: ReelDraft) => reelPostProblem({ text: d.caption });

/** The request body for POST content (the server's ReelPostInput). */
export const reelBody = (d: ReelDraft) => ({ channel: REEL_POST_CHANNEL, text: d.caption.trim(), ...(d.video ? { videoKey: d.video.key } : {}), ...(d.alsoFacebook ? { alsoFacebook: true } : {}) });

/** New post's Instagram Reel fields: its caption and a video the person uploads, now or later on the post. With Reels on, a link to make one there instead. */
export function ReelPostFields({ base, value, onChange, reelsOn, onBusy, onLeave }: { base: string; value: ReelDraft; onChange: Dispatch<SetStateAction<ReelDraft>>; reelsOn: boolean; onBusy: (busy: boolean) => void; /** The Reels link was followed: close the dialog. */ onLeave: () => void }) {
  const set = (patch: Partial<ReelDraft>) => onChange((d) => ({ ...d, ...patch }));
  const length = value.caption.trim().length;
  const max = captionMaxFor(REEL_POST_CHANNEL);
  const tags = hashtagCount(value.caption);
  const tagsMax = hashtagLimitFor(REEL_POST_CHANNEL).max;
  return (
    <>
      {reelsOn && (
        <p className="text-sm text-muted-foreground">
          Or make one in <Link href="/reels" onClick={onLeave} className="font-medium text-foreground underline underline-offset-4">Reels</Link>.
        </p>
      )}
      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1.5 font-medium">Video (optional)</legend>
        {value.video ? (
          <ClipPreview url={value.video.previewUrl} title={value.video.title} onChange={() => set({ video: null })} />
        ) : (
          <>
            <ClipUpload base={base} kind="reel" help={`${REEL_UPLOAD_TEXT}.`} onClip={(c) => set({ video: { key: c.key!, previewUrl: c.previewUrl, title: c.title } })} onBusy={onBusy} />
            <p className="text-xs text-muted-foreground">You can add the video later, on the post. The reel can’t be approved or published without it.</p>
          </>
        )}
      </fieldset>
      <div className="flex flex-col gap-1.5 text-sm font-medium">
        <span className="flex justify-between gap-2">
          <label htmlFor="new-reel-caption">Caption</label>
          <span id="new-reel-caption-count" className="flex gap-3 text-xs font-normal tabular-nums text-muted-foreground">
            {tags > 0 && <span className={cn(tags > tagsMax && "text-destructive")}>{`${tags}/${tagsMax} hashtags`}</span>}
            <span className={cn(length > max && "text-destructive")}>{`${length}/${max}`}</span>
          </span>
        </span>
        <Textarea id="new-reel-caption" value={value.caption} onChange={(e) => set({ caption: e.target.value })} rows={6} aria-describedby="new-reel-caption-count" />
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <label className="flex min-h-11 w-fit items-center gap-2 sm:min-h-0">
          <input type="checkbox" checked={value.alsoFacebook} onChange={(e) => set({ alsoFacebook: e.target.checked })} aria-describedby="new-reel-facebook" className="size-4 accent-primary" />
          Also for Facebook
        </label>
        <p id="new-reel-facebook" className="text-xs text-muted-foreground">Marks this reel for both. For now it is published on Instagram only: Facebook Reels are coming.</p>
      </div>
    </>
  );
}
