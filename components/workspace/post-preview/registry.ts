import type { ComponentType } from "react";
import type { SpecChannel } from "@/shared";
import { FacebookPost } from "@/components/workspace/post-preview/facebook";
import { InstagramPost, InstagramReel, InstagramStory } from "@/components/workspace/post-preview/instagram";
import { LinkedInPost } from "@/components/workspace/post-preview/linkedin";
import { PinterestPin } from "@/components/workspace/post-preview/pinterest";
import { ThreadsPost } from "@/components/workspace/post-preview/threads";
import { XPost } from "@/components/workspace/post-preview/x";
import { YouTubeVideo } from "@/components/workspace/post-preview/youtube";
import type { MockProps, PreviewView } from "@/components/workspace/post-preview/types";

export type PreviewEntry = {
  mock: ComponentType<MockProps>;
  platform: string;
  format: string | ((view: PreviewView | null) => string);
  /** Mobile only (Reels, Stories and Shorts have no wider layout): fixed per format, or from the version (a Short). */
  vertical?: boolean | ((view: PreviewView | null) => boolean);
};

const short = (view: PreviewView | null) => view?.fields.platform === "youtube" && view.fields.short;

/** The platform mock per format: the extension point. */
export const PREVIEWS: Record<SpecChannel, PreviewEntry> = {
  INSTAGRAM_POST: { mock: InstagramPost, platform: "Instagram", format: "Feed post" },
  INSTAGRAM_CAROUSEL: { mock: InstagramPost, platform: "Instagram", format: "Carousel" },
  INSTAGRAM_REEL: { mock: InstagramReel, platform: "Instagram", format: "Reel", vertical: true },
  INSTAGRAM_STORY: { mock: InstagramStory, platform: "Instagram", format: "Story", vertical: true },
  FACEBOOK_POST: { mock: FacebookPost, platform: "Facebook", format: "Page post" },
  FACEBOOK_REEL: { mock: InstagramReel, platform: "Facebook", format: "Reel", vertical: true },
  FACEBOOK_STORY: { mock: InstagramStory, platform: "Facebook", format: "Story", vertical: true },
  PINTEREST_PIN: { mock: PinterestPin, platform: "Pinterest", format: "Pin" },
  THREADS_POST: { mock: ThreadsPost, platform: "Threads", format: "Post" },
  LINKEDIN_POST: { mock: LinkedInPost, platform: "LinkedIn", format: "Company post" },
  X_POST: { mock: XPost, platform: "X", format: "Post" },
  YOUTUBE_VIDEO: { mock: YouTubeVideo, platform: "YouTube", format: (v) => (short(v) ? "Short" : "Video"), vertical: short },
};

/** The entry's format and whether it is vertical, for this version. */
export const formatOf = (e: PreviewEntry, view: PreviewView | null) => (typeof e.format === "function" ? e.format(view) : e.format);
export const isVertical = (e: PreviewEntry | undefined, view: PreviewView | null) => (typeof e?.vertical === "function" ? e.vertical(view) : !!e?.vertical);
