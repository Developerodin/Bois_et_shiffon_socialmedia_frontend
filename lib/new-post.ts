import { channelsOf } from "@/lib/calendar-filter";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import { CHANNEL_PROVIDER } from "@/lib/social-channels";
import { AI_POST_CHANNELS, REEL_POST_CHANNEL, VIDEO_POST_CHANNELS, WRITTEN_POST_CHANNELS, type WrittenPostChannel } from "@/shared";

/**
 * What New post does with a channel: "ai" the Creator drafts it from a product photo (the server's NewPostInput);
 * "written" the person writes it (WrittenPostInput); "reel" they upload a video and write its caption (ReelPostInput);
 * "story" is made elsewhere (the mobile app), so the dialog points there instead of creating anything; "youtube" the person picks a video (a Studio reel or an uploaded
 * clip) and writes its title and description (the server's YouTubePostInput).
 */
export type ComposeKind = "ai" | "written" | "reel" | "story" | "youtube";

/** One text and its pictures as two posts, one for each (owner, 2026-12-17). Only offered without a channel filter. */
export const INSTAGRAM_AND_FACEBOOK = "INSTAGRAM_AND_FACEBOOK";
const BOTH: ComposeChoice = { channel: INSTAGRAM_AND_FACEBOOK, label: "Instagram and Facebook", kind: "written" };
/** The channels a choice makes a post for: both, Instagram's a carousel from two pictures on, or its own. */
export const channelsFor = (choice: string, pictures: number): WrittenPostChannel[] =>
  choice === INSTAGRAM_AND_FACEBOOK ? [pictures > 1 ? "INSTAGRAM_CAROUSEL" : "INSTAGRAM_POST", "FACEBOOK_POST"] : isWrittenChannel(choice) ? [choice] : [];
export type ComposeChoice = { channel: string; label: string; kind: ComposeKind };

const kindOf = (channel: string): ComposeKind =>
  (AI_POST_CHANNELS as readonly string[]).includes(channel) ? "ai" : channel === REEL_POST_CHANNEL ? "reel" : channel === "INSTAGRAM_STORY" ? "story" : (VIDEO_POST_CHANNELS as readonly string[]).includes(channel) ? "youtube" : "written";

/** Every choice, in the order the dialog lists them: the Instagram formats, then the other channels. */
export const COMPOSE_CHOICES: readonly ComposeChoice[] = [...AI_POST_CHANNELS, REEL_POST_CHANNEL, "INSTAGRAM_STORY", ...WRITTEN_POST_CHANNELS, ...VIDEO_POST_CHANNELS].map((channel) => ({
  channel,
  label: CHANNEL_LABEL[channel] ?? channel,
  kind: kindOf(channel),
}));

/**
 * The choices New post offers for a calendar's channel filter (cf_channel: a channel or a group): that channel's or
 * group's, in the dialog's order; no filter, or one New post knows nothing of, offers every choice. The first is where
 * the dialog starts.
 */
export function composeChoices(filter?: string): readonly ComposeChoice[] {
  if (!filter) return [...COMPOSE_CHOICES.slice(0, 2), BOTH, ...COMPOSE_CHOICES.slice(2)];
  const wanted = channelsOf(filter);
  const mine = COMPOSE_CHOICES.filter((c) => wanted.includes(c.channel));
  return mine.length ? mine : composeChoices();
}

export const isWrittenChannel = (channel: string): channel is (typeof WRITTEN_POST_CHANNELS)[number] => (WRITTEN_POST_CHANNELS as readonly string[]).includes(channel);

/** No publishing API (LinkedIn, X): planned and approved here, posted by a person. */
export const postedByHand = (channel: string): boolean => CHANNEL_PROVIDER[channel] === null;
