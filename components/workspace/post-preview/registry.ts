import type { ComponentType } from "react";
import type { SpecChannel } from "@/shared";
import { FacebookPost } from "@/components/workspace/post-preview/facebook";
import { InstagramPost, InstagramReel, InstagramStory } from "@/components/workspace/post-preview/instagram";
import { PinterestPin } from "@/components/workspace/post-preview/pinterest";
import type { MockProps } from "@/components/workspace/post-preview/types";

/**
 * The platform mock per format: the extension point. Threads, LinkedIn, X and YouTube (a later branch) are not listed
 * yet; the page shows their posted text (ChannelPostPreview) and says their preview comes later.
 */
export const PREVIEWS: Partial<Record<SpecChannel, { mock: ComponentType<MockProps>; platform: string; format: string; /** Mobile only (Reels and Stories have no wider layout). */ vertical?: boolean }>> = {
  INSTAGRAM_POST: { mock: InstagramPost, platform: "Instagram", format: "Feed post" },
  INSTAGRAM_CAROUSEL: { mock: InstagramPost, platform: "Instagram", format: "Carousel" },
  INSTAGRAM_REEL: { mock: InstagramReel, platform: "Instagram", format: "Reel", vertical: true },
  INSTAGRAM_STORY: { mock: InstagramStory, platform: "Instagram", format: "Story", vertical: true },
  FACEBOOK_POST: { mock: FacebookPost, platform: "Facebook", format: "Page post" },
  PINTEREST_PIN: { mock: PinterestPin, platform: "Pinterest", format: "Pin" },
};
