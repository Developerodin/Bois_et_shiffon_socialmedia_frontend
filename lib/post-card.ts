import type { Connection } from "@/components/settings/api";
import { CHANNEL_PROVIDER } from "@/lib/social-channels";
import { CHANNEL_SPEC, safeHttpUrl, type ChannelSpec } from "@/shared";

/** Whether a channel posts a story: its draft has frames, and no caption, hashtags or slides to read. */
export const isStoryChannel = (channel: string): boolean => (CHANNEL_SPEC as Record<string, ChannelSpec>)[channel]?.media.kind === "frames";

/** How to change a story. The phone opens Instagram stories only; a Facebook one is a copy, which nobody can edit by hand yet. `asked`: changes were asked for already. */
export const storyEditText = (channel: string, asked = false): string =>
  channel === "FACEBOOK_STORY" ? `${asked ? "" : "To change the words, ask for changes. "}To change the pictures, change the Instagram story, delete this copy and copy again.` : "Stories are edited on the phone.";

/** The parts of a calendar post its card reads; ContentItem satisfies it. */
export type CardPost = {
  channel: string;
  firstFrameUrl?: string | null;
  /** The account its scheduled or published attempt uses (GET content); older servers omit it. */
  publishConnectionId?: string | null;
  /** The account a workflow planned it for, and that workflow; older servers omit them. */
  connectionId?: string | null;
  workflowId?: string | null;
  /** A Pinterest Pin's planned board, by the name stored with the plan (no Pinterest call); older servers omit it. */
  plannedBoardName?: string | null;
  latest: { body: { pinLink?: string }; photoUrls?: string[] } | null;
};

/**
 * The Facebook Page a Facebook post, Reel or story goes to, by name: its scheduled or published attempt's account, else the brand's
 * one working Facebook Pages connection. Nothing when the connections aren't known (`connections` null: the role can't
 * read them, or they haven't loaded), when several Pages could take it and none is chosen yet, or when the attempt's
 * account is no longer connected.
 */
export function facebookPage(p: Pick<CardPost, "channel" | "publishConnectionId">, connections: readonly Connection[] | null): string | null {
  if (CHANNEL_PROVIDER[p.channel] !== "META" || !connections) return null;
  if (p.publishConnectionId) return connections.find((c) => c.id === p.publishConnectionId)?.displayName ?? null;
  const pages = connections.filter((c) => c.provider === CHANNEL_PROVIDER.FACEBOOK_POST && c.status === "ACTIVE");
  return pages.length === 1 ? pages[0].displayName : null;
}

/**
 * Which of several accounts a post is for (flag `multi-account`), where its network has more than one connected: its
 * attempt's account, else the one its workflow planned it for. A workflow's post with none says so, never guessing one
 * that may have its own copy.
 */
export function plannedAccount(p: CardPost, connections: readonly Connection[] | null): string | null {
  const mine = (connections ?? []).filter((c) => c.provider === CHANNEL_PROVIDER[p.channel] && c.status !== "REVOKED");
  if (mine.length < 2) return null;
  const id = p.publishConnectionId ?? p.connectionId;
  return id ? (mine.find((c) => c.id === id)?.displayName ?? null) : p.workflowId ? "No account chosen" : null;
}

/** Instagram's formats, and Facebook's besides its plain post, in a word, for a card that already shows the network's mark; other channels have one format. */
export const FORMAT: Record<string, string> = { INSTAGRAM_POST: "Post", INSTAGRAM_CAROUSEL: "Carousel", INSTAGRAM_REEL: "Reel", INSTAGRAM_STORY: "Story", FACEBOOK_REEL: "Reel", FACEBOOK_STORY: "Story" };
/** FORMAT and Facebook's plain post, for the editor's Type choice and the history. Not in FORMAT: cards would name it too. */
export const TYPE_NAME: Record<string, string> = { FACEBOOK_POST: "Post", ...FORMAT };

/**
 * What a post's card can say beyond its channel, time and status, all from the post record (GET content): its
 * Instagram format, how many pictures a carousel has, where a pin leads (the host only), and its picture: a story's first
 * rendered frame, else the draft's cover (photoUrls[0], a studio reel's first scene), and a Facebook Post's Page
 * (facebookPage, from `connections`) or a pin's planned board. Anything missing is left out. `several` (flag
 * `multi-account`): the account it is for where the network has several (plannedAccount), in place of the Page.
 * ponytail: an X thread or a LinkedIn document aren't on the post record, so cards can't show them.
 */
export function postCardDetails(p: CardPost, connections: readonly Connection[] | null = null, several = false): { format: string | null; pictures: number | null; pinHost: string | null; page: string | null; account: string | null; board: string | null; thumb: string | null } {
  const photos = p.latest?.photoUrls ?? [];
  const account = several ? plannedAccount(p, connections) : null;
  return {
    format: FORMAT[p.channel] ?? null,
    pictures: p.channel === "INSTAGRAM_CAROUSEL" && photos.length ? photos.length : null,
    pinHost: p.channel === "PINTEREST_PIN" ? (safeHttpUrl(p.latest?.body.pinLink)?.host ?? null) : null,
    page: account ? null : facebookPage(p, connections),
    account,
    board: p.channel === "PINTEREST_PIN" ? p.plannedBoardName || null : null,
    thumb: (isStoryChannel(p.channel) ? p.firstFrameUrl : photos[0]) ?? null,
  };
}

/** The details as one short line of words ("Carousel · 4 pictures", "Board: Kitchen · Leads to shop.example", "Page: Oak & Co"), or "" for none. */
export function postCardLine(d: Pick<ReturnType<typeof postCardDetails>, "format" | "pictures" | "pinHost"> & { page?: string | null; account?: string | null; board?: string | null }): string {
  return [d.format, d.pictures ? `${d.pictures} ${d.pictures === 1 ? "picture" : "pictures"}` : null, d.board ? `Board: ${d.board}` : null, d.pinHost ? `Leads to ${d.pinHost}` : null, d.page ? `Page: ${d.page}` : null, d.account ? `Account: ${d.account}` : null].filter(Boolean).join(" · ");
}

/** Whether two signed links point at the same stored file (they differ only in their signature and date). */
export function sameSignedObject(a: string, b: string): boolean {
  try {
    const x = new URL(a), y = new URL(b);
    return x.origin === y.origin && x.pathname === y.pathname;
  } catch {
    return false;
  }
}

/** A post's products as its card names them (GET content's `products`): the first, then "+N" for the rest; "" for none. */
export function productLabel(products: readonly { id: string; name: string }[] | undefined): string {
  if (!products?.length) return "";
  return products.length === 1 ? products[0].name : `${products[0].name} +${products.length - 1}`;
}
