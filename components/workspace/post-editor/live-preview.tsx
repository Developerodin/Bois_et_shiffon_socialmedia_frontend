"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { PhoneLoading } from "@/components/calendar/calendar-skeletons";
import { LoadFailed } from "@/components/ui/load-failed";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import type { ContentItem } from "@/components/workspace/content-panels";
import type { UnsavedDraft } from "@/components/workspace/draft-editor";
import { PostCanvas } from "@/components/workspace/post-preview/post-canvas";
import { isVertical, PREVIEWS } from "@/components/workspace/post-preview/registry";
import type { Device, PreviewResponse, StoredDraft } from "@/components/workspace/post-preview/types";
import { usePostPreview } from "@/components/workspace/post-preview/use-post-preview";
import { PinTitleOver, PostedCount, type Posted } from "@/components/workspace/post-review/draft-section";
import { CHANNEL_PROVIDER, postedByHand } from "@/lib/social-channels";
import { brandBase } from "@/lib/tasks-api";
import type { SpecChannel } from "@/shared";

/** How long after the last change the preview is read again. */
export const PREVIEW_AFTER_MS = 600;

/**
 * The post as it goes out, from the draft as typed: the Post Preview's own read and PostCanvas, so the editor, the
 * preview page and the calendar draw the same post. One read once typing stops; an answer to an older one is dropped
 * (usePostPreview). The last preview stays up while the next is read and when that fails, with a line that says so:
 * editing and saving never wait for it. `latest`: where the draft is kept for this read and for "Preview as it will look".
 * Ceiling: every pause is one request; a server that should hear less often needs a longer PREVIEW_AFTER_MS.
 */
export function LivePreview({ workspaceId, brandId, item, draft, posted, latest }: { workspaceId: string; brandId: string; item: ContentItem; draft: UnsavedDraft; posted: Posted; latest: RefObject<UnsavedDraft | null> }) {
  // Before usePostPreview's own effect, which reads it.
  useEffect(() => {
    latest.current = draft;
  });
  const unsaved = useCallback((): StoredDraft | null => {
    const d = latest.current;
    return d && { workspaceId, brandId, postId: item.id, baseVersion: d.baseVersion, channel: d.channel ?? item.channel, body: d.body, savedAt: "" };
  }, [latest, workspaceId, brandId, item.id, item.channel]);
  const { load, failed, onFailed, nonce, retry } = usePostPreview({ base: brandBase(workspaceId, brandId), postId: item.id, unsaved, revision: JSON.stringify([draft.channel, draft.body]), delayMs: PREVIEW_AFTER_MS });

  const [good, setGood] = useState<PreviewResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (load.state === "ok" && load.data !== good) {
    setGood(load.data);
    setProblem(null);
  }
  const why = load.state === "failed" ? load.message ?? "Try again." : load.state === "missing" ? "This post is no longer here." : null;
  if (why && why !== problem) setProblem(why);

  // Another video: a placeholder for the old one, which couldn't be played, doesn't stand for it.
  const { videoKey } = draft.body;
  const shownVideo = useRef(videoKey);
  useEffect(() => {
    if (shownVideo.current === videoKey) return;
    shownVideo.current = videoKey;
    retry();
  }, [videoKey, retry]);

  const [device, setDevice] = useState<Device>("mobile");
  const view = good?.unsaved ?? null;
  // Its own account, or the only one: with several and none chosen, naming the first would be a guess.
  const account = good && (good.accounts.find((a) => a.id === good.item.connectionId) ?? (good.accounts.length === 1 ? good.accounts[0] : null));
  const vertical = !!good && isVertical(PREVIEWS[good.item.channel as SpecChannel], view);
  const channel = draft.channel ?? item.channel;
  return (
    <section aria-labelledby="ed-preview-h" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h2 id="ed-preview-h" className="text-sm font-semibold">Preview</h2>
        {vertical ? (
          <p className="text-xs text-muted-foreground">Full screen on a phone only.</p>
        ) : (
          <SegmentedRadios size="sm" label="View" name="ed-device" value={device} onChange={setDevice} options={[{ value: "mobile", label: "Mobile" }, { value: "desktop", label: "Desktop" }]} />
        )}
      </div>
      {problem && <LoadFailed what="the preview" message={`The preview couldn't update${good ? ", so it shows an earlier edit" : ""}. ${problem}`} onRetry={retry} />}
      {good ? (
        <PostCanvas phone={device === "mobile" || vertical} className="border-0 bg-accent sm:px-4 sm:py-4" data={good} view={view} name={account?.displayName ?? good.brandName} device={device} failed={failed} onFailed={onFailed} nonce={nonce} />
      ) : (
        !problem && <PhoneLoading />
      )}
      <div className="flex flex-col gap-1">
        {channel === "PINTEREST_PIN" && <PinTitleOver title={posted.title} />}
        {/* Until the preview has answered for this channel, only X is known to be by hand. */}
        <PostedCount channel={channel} text={posted.text} note={false} byHand={good?.item.channel === channel ? postedByHand(channel, good.byHand) : CHANNEL_PROVIDER[channel] === null} />
      </div>
    </section>
  );
}
