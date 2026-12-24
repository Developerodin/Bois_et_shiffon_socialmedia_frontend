import type { ComponentType } from "react";
import { FileText } from "lucide-react";
import { FacebookMark, InstagramMark, LinkedInMark, MetaMark, PinterestMark, ThreadsMark, XMark, YouTubeMark } from "@/components/icons/brand-marks";

/**
 * A post's channel and status in words, and each channel's icon. Kept out of content-panels so the task pages and the
 * Social & Content page don't load the Overview's panels.
 */
export const CHANNEL_LABEL: Record<string, string> = {
  INSTAGRAM_POST: "Instagram post",
  INSTAGRAM_CAROUSEL: "Instagram carousel",
  INSTAGRAM_REEL: "Instagram Reel",
  INSTAGRAM_STORY: "Instagram story",
  FACEBOOK_POST: "Facebook",
  FACEBOOK_REEL: "Facebook Reel",
  FACEBOOK_STORY: "Facebook story",
  PINTEREST_PIN: "Pinterest",
  THREADS_POST: "Threads",
  LINKEDIN_POST: "LinkedIn",
  X_POST: "X",
  YOUTUBE_VIDEO: "YouTube",
};
/** The calendar's channel groups (CHANNEL_GROUPS in shared/channel-groups.ts) in words. */
export const CHANNEL_GROUP_LABEL: Record<string, string> = {
  meta: "Meta: Facebook + Instagram",
  instagram: "Instagram: all formats",
  facebook: "Facebook: all formats",
};
/** A channel or a channel group in words; an unknown value as itself. */
export const channelLabel = (v: string): string => CHANNEL_GROUP_LABEL[v] ?? CHANNEL_LABEL[v] ?? v;
export const STATUS_LABEL: Record<string, string> = {
  PLANNED: "Planned",
  BRIEF_READY: "Brief ready",
  DRAFT_REVIEW: "Draft in review",
  AWAITING_APPROVAL: "Awaiting approval",
  APPROVED: "Approved",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
  REVIEWED: "Reviewed",
  REJECTED: "Rejected",
  BLOCKED: "Blocked",
};
export const WONT_GO_OUT = "Won’t go out";
type Stands = { status: string; /** Booked, and its channel was switched off since. */ wontGoOut?: string | null };
/** A post's status in words. Its stored status stays Scheduled when it won't go out. */
export const statusLabel = (i: Stands): string => (i.wontGoOut ? WONT_GO_OUT : STATUS_LABEL[i.status] ?? i.status);
/** The status its badge is coloured by: one that went wrong, or won't go out, stands out. */
export const badgeStatus = (i: Stands & { publishIssue?: string | null }): string => i.publishIssue ?? (i.wontGoOut ? "HOLD" : i.status);

/** Any icon a channel list can show: a network's own mark or a Lucide icon. */
export type ChannelIcon = ComponentType<{ className?: string }>;

/**
 * Each channel's (and channel group's) network mark; the name or tooltip says the format in words, so Instagram's
 * formats share its mark.
 */
export const CHANNEL_ICON: Record<string, ChannelIcon> = {
  INSTAGRAM_POST: InstagramMark,
  INSTAGRAM_CAROUSEL: InstagramMark,
  INSTAGRAM_REEL: InstagramMark,
  INSTAGRAM_STORY: InstagramMark,
  FACEBOOK_POST: FacebookMark,
  FACEBOOK_REEL: FacebookMark,
  FACEBOOK_STORY: FacebookMark,
  PINTEREST_PIN: PinterestMark,
  THREADS_POST: ThreadsMark,
  LINKEDIN_POST: LinkedInMark,
  X_POST: XMark,
  YOUTUBE_VIDEO: YouTubeMark,
  meta: MetaMark,
  instagram: InstagramMark,
  facebook: FacebookMark,
};
export const channelIcon = (v: string): ChannelIcon => CHANNEL_ICON[v] ?? FileText;

/** A reel the person made for Facebook too (New post's tick box). Only Instagram publishes it so far. */
export const forFacebookToo = (p: { brief?: unknown }): boolean => (p.brief as { alsoFacebook?: unknown } | null | undefined)?.alsoFacebook === true;
/** A post's channel in words, with Facebook when it is meant for both. */
export const channelText = (p: { channel: string; brief?: unknown }): string => `${CHANNEL_LABEL[p.channel] ?? p.channel}${forFacebookToo(p) ? " + FB" : ""}`;
