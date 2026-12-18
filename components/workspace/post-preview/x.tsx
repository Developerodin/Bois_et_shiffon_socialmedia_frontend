"use client";

import { BarChart2, Bookmark, Heart, MessageCircle, MoreHorizontal, Repeat2, Share } from "lucide-react";
import { Avatar, Expandable, Linked, PLATFORM_FONT, PostPictures } from "@/components/workspace/post-preview/platform-bits";
import type { MockProps } from "@/components/workspace/post-preview/types";
import { CAPTION_LIMITS, postedLength } from "@/shared";
import { cn } from "@/lib/utils";

/** Where X folds a post: past 280 characters, behind "Show more", also for an account with X Premium. */
export const X_FOLD = CAPTION_LIMITS.xMax;

/**
 * A post on X: the avatar and the connected account's handle (the business's name while none is connected: no handle is
 * made up), the text with "Show more" past 280, its pictures at the first one's shape, and the actions as icons only (no counts).
 * One post, never a thread. The character count and "posted by hand" stay outside, in the panel.
 */
export function XPost({ view, name, device, failed, onFailed, nonce }: MockProps) {
  const f = view.fields.platform === "x" ? view.fields : null;
  // A server older than these fields sends only the posted text and pictures: show those rather than "No text."
  const text = f ? f.text : view.text;
  const keys = f?.pictures ?? view.pictures.map((p) => p.key);
  return (
    <article aria-label="X post preview" style={PLATFORM_FONT} className={cn("mx-auto w-full overflow-hidden rounded-lg border border-neutral-200 bg-white text-neutral-950 shadow-sm", device === "expanded" && "max-w-[600px]")}>
      <div className="flex gap-3 px-4 py-3">
        <Avatar name={name} className="size-10 text-base" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center gap-1.5 leading-tight">
            <p className="truncate text-[15px] font-bold">{name}</p>
            <span className="shrink-0 text-[15px] text-neutral-500">· now</span>
            <MoreHorizontal aria-hidden className="ml-auto size-5 shrink-0 text-neutral-500" />
          </div>
          {text ? (
            <p className="whitespace-pre-wrap break-words text-[15px] leading-snug">
              <Expandable text={text} limit={postedLength("X_POST", text) <= X_FOLD ? text.length : X_FOLD} more="Show more" spaced moreClass="text-sky-600" render={(t) => <Linked text={t} linkClass="text-sky-600" />} />
            </p>
          ) : (
            <p className="text-sm text-neutral-500">No text.</p>
          )}
          <PostPictures view={view} keys={keys} label="X picture" min={0.75} max={1.91} frame="w-full overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100" failed={failed} onFailed={onFailed} nonce={nonce} />
          <div aria-hidden className="flex items-center justify-between pt-1 text-neutral-500">
            <MessageCircle className="size-[18px]" />
            <Repeat2 className="size-[18px]" />
            <Heart className="size-[18px]" />
            <BarChart2 className="size-[18px]" />
            <span className="flex gap-3"><Bookmark className="size-[18px]" /><Share className="size-[18px]" /></span>
          </div>
        </div>
      </div>
    </article>
  );
}
