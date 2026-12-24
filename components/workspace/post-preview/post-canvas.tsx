"use client";

import type { ReactNode } from "react";
import { ChannelPostPreview } from "@/components/workspace/post-review/draft-section";
import { isVertical, PREVIEWS } from "@/components/workspace/post-preview/registry";
import { defaultAccount } from "@/components/workspace/release";
import { CHANNEL_PROVIDER } from "@/lib/social-channels";
import type { Device, MockProps, PreviewResponse, PreviewView } from "@/components/workspace/post-preview/types";
import { cn } from "@/lib/utils";
import type { SpecChannel } from "@/shared";

/**
 * How wide the simulated post is per view: a phone's column; the platform's desktop feed column; and the post opened on
 * its own on desktop (Instagram's post window, Facebook's photo viewer, Pinterest's close-up), picture beside the text.
 */
const WIDTH: Record<Device, string> = { mobile: "max-w-[375px]", desktop: "max-w-[500px]", expanded: "max-w-[960px]" };

type Media = Pick<MockProps, "failed" | "onFailed" | "nonce">;

/**
 * The account a preview is drawn for: the one asked for, else the one the publish form starts on (defaultAccount): the
 * post's own, else the first, but on LinkedIn and X never another account than its own. Null without any, and for a pin that
 * names none of several accounts: its board decides, which the preview doesn't know.
 */
export const previewAccount = (d: PreviewResponse, wanted: string | null = null) =>
  d.accounts.find((a) => a.id === wanted) ?? (d.item.channel === "PINTEREST_PIN" && !d.item.connectionId && d.accounts.length > 1 ? undefined : d.accounts.find((a) => a.id === defaultAccount(d.accounts, d.item.connectionId, undefined, CHANNEL_PROVIDER[d.item.channel]))) ?? null;

/** How many pictures, frames or videos a version posts, in words: "3 pictures"; "no video yet" for a video post without one. */
export function mediaText(view: PreviewView | null): string {
  const f = view?.fields;
  if (view && !view.video && (((f?.platform === "instagram" || f?.platform === "facebook") && f.format === "reel") || f?.platform === "youtube")) return "no video yet";
  const n = view ? (view.video ? 1 : 0) + (view.frames.length || view.pictures.length) : 0;
  return `${n} ${view?.frames.length ? "frame" : view?.video ? "video" : "picture"}${n === 1 ? "" : "s"}`;
}

/** One version in its platform's own look, on the canvas: the page's grey, so the white post stands on it. */
export function PostCanvas({ data, view, name, device, className, phone = false, ...media }: { data: PreviewResponse; view: PreviewView | null; name: string; device: Device; className?: string; /** A plain phone outline around the post. */ phone?: boolean } & Media) {
  const entry = PREVIEWS[data.item.channel as SpecChannel];
  const vertical = isVertical(entry, view);
  const post = !view ? (
    <p className="text-sm text-muted-foreground">This post has no draft yet. Its agents write the first one.</p>
  ) : entry ? (
    // Keyed per version: an opened "more" or the last picture's shape doesn't carry over to another one.
    <entry.mock key={data.unsaved ? "unsaved" : data.version?.version} view={view} item={data.item} name={name} device={device} {...media} />
  ) : (
    // A channel newer than this page (every ContentChannel has a mock today): its posted text.
    <ChannelPostPreview channel={data.item.channel} posted={{ text: view.text }} premium={view.premium} />
  );
  return (
    <div className={cn("flex min-w-0 justify-center rounded-card border border-card-line bg-surface-canvas px-2 py-3 sm:px-6 sm:py-8", className)}>
      {phone ? (
        <PhoneOutline className={vertical ? "max-w-[min(391px,calc((100dvh-8rem)*9/16+16px))] min-w-[min(296px,100%)]" : undefined}>{post}</PhoneOutline>
      ) : (
        <div className={cn("@container w-full", vertical ? "max-w-[min(420px,calc((100dvh-8rem)*9/16))] min-w-[280px] max-sm:max-w-full" : WIDTH[device])}>{post}</div>
      )}
    </div>
  );
}

/** A plain phone: an outline only, no platform bar or status bar, since the post is all that is simulated. It takes the place of the post's own frame. */
export function PhoneOutline({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("h-fit w-full max-w-[391px] rounded-[2rem] border border-border bg-card p-[7px]", className)}>
      <div className="@container min-h-96 overflow-hidden rounded-[1.5rem] [&>article]:rounded-none [&>article]:border-0 [&>article]:shadow-none">{children}</div>
    </div>
  );
}
