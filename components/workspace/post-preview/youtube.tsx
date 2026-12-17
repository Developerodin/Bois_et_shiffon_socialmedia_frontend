"use client";

import { Download, MessageSquare, MoreVertical, Share, ThumbsDown, ThumbsUp } from "lucide-react";
import { Avatar, Expandable, Linked, PLATFORM_FONT, PostVideo } from "@/components/workspace/post-preview/platform-bits";
import type { MockProps } from "@/components/workspace/post-preview/types";
import { cn } from "@/lib/utils";

/** Where the watch page folds the description behind "…more": about three lines, roughly 160 characters. */
export const YOUTUBE_DESCRIPTION_FOLD = 160;

const NO_TITLE = "No title yet";

/**
 * A YouTube post: a Short (vertical, from the video: mobile only) or a video. Title and description exactly as
 * uploaded (the description with #Shorts added to a Short), the channel's initial and name, the post's own video.
 * Subscribe and the actions are visual only; no views, likes or dates are made up.
 * - Mobile: the watch page (player, title, channel, the description folded).
 * - Desktop: a tile in the home grid (the video, two lines of title, the channel).
 * - Expanded: the watch page on desktop, the player full width.
 */
export function YouTubeVideo(props: MockProps) {
  const f = props.view.fields.platform === "youtube" ? props.view.fields : null;
  if (f?.short) return <YouTubeShort {...props} />;
  const { view, name, device, failed, onFailed, nonce } = props;
  const title = f?.title || NO_TITLE;
  // A server older than these fields sends no title, only the posted text: show that as the description.
  const description = f ? f.description : props.view.text;
  const player = (
    <div className="aspect-video w-full overflow-hidden bg-black">
      <PostVideo video={view.video} failed={failed} onFailed={onFailed} nonce={nonce} label="The video this post uploads" />
    </div>
  );
  if (device === "desktop") {
    return (
      <article aria-label="YouTube video preview" style={PLATFORM_FONT} className="mx-auto flex w-[360px] max-w-full flex-col gap-3 text-neutral-950">
        <div className="overflow-hidden rounded-xl">{player}</div>
        <div className="flex gap-3">
          <Avatar name={name} className="size-9 text-sm" />
          <div className="min-w-0 flex-1">
            <h3 className={cn("line-clamp-2 break-words text-base font-semibold leading-snug", !f?.title && "text-neutral-500")}>{title}</h3>
            <p className="mt-1 truncate text-sm text-neutral-600">{name}</p>
          </div>
          <MoreVertical aria-hidden className="size-5 shrink-0 text-neutral-600" />
        </div>
      </article>
    );
  }
  const wide = device === "expanded";
  return (
    <article aria-label="YouTube video preview" style={PLATFORM_FONT} className={cn("w-full overflow-hidden bg-white text-neutral-950", wide ? "rounded-xl border border-neutral-200 shadow-sm" : "rounded-lg border border-neutral-200 shadow-sm")}>
      {player}
      <div className={cn("flex flex-col gap-3", wide ? "p-5" : "p-3")}>
        <h3 className={cn("break-words font-semibold leading-snug", wide ? "text-xl" : "text-lg", !f?.title && "text-neutral-500")}>{title}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <Avatar name={name} className="size-9 text-sm" />
          <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{name}</p>
          <span aria-hidden className="rounded-full bg-neutral-950 px-4 py-2 text-sm font-semibold text-white">Subscribe</span>
          {wide && (
            <span aria-hidden className="flex items-center gap-2 text-neutral-800">
              <span className="flex items-center gap-3 rounded-full bg-neutral-100 px-4 py-2"><ThumbsUp className="size-5" /><ThumbsDown className="size-5" /></span>
              <span className="flex items-center gap-1.5 rounded-full bg-neutral-100 px-4 py-2 text-sm font-semibold"><Share className="size-4" /> Share</span>
              <span className="flex items-center gap-1.5 rounded-full bg-neutral-100 px-4 py-2 text-sm font-semibold"><Download className="size-4" /> Download</span>
            </span>
          )}
        </div>
        <div className="rounded-xl bg-neutral-100 p-3 text-sm leading-snug">
          {description ? (
            <p className="whitespace-pre-wrap break-words">
              <Expandable text={description} limit={YOUTUBE_DESCRIPTION_FOLD} more="…more" moreClass="font-semibold" render={(t) => <Linked text={t} linkClass="text-sky-700" />} />
            </p>
          ) : (
            <p className="text-neutral-500">No description.</p>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * A Short: the video at 9:16, the title over its foot (two lines), the channel and a visual Subscribe, the actions
 * down the right as icons only (no counts). The description isn't shown on a Short as it plays.
 */
function YouTubeShort({ view, name, failed, onFailed, nonce }: MockProps) {
  const f = view.fields.platform === "youtube" ? view.fields : null;
  return (
    <article aria-label="YouTube Short preview" style={PLATFORM_FONT} className="relative mx-auto aspect-[9/16] w-full overflow-hidden rounded-lg bg-black text-white">
      <PostVideo video={view.video} failed={failed} onFailed={onFailed} nonce={nonce} label="The Short this post uploads" />
      <div aria-hidden className="pointer-events-none absolute bottom-24 right-2 flex flex-col items-center gap-5">
        <ThumbsUp className="size-6" />
        <ThumbsDown className="size-6" />
        <MessageSquare className="size-6" />
        <Share className="size-6" />
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-12 bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pr-14 pt-10">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Avatar name={name} className="size-7 text-xs" />
          <span className="truncate">{name}</span>
          <span aria-hidden className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-neutral-950">Subscribe</span>
        </p>
        <p className={cn("mt-1.5 line-clamp-2 break-words text-sm", !f?.title && "text-neutral-300")}>{f?.title || NO_TITLE}</p>
      </div>
    </article>
  );
}
