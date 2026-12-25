import { ApiError, errorMessage } from "@/components/settings/api";
import { picturesProblem } from "@/components/workspace/post-editor/media-manager";
import { channelsOf } from "@/lib/calendar-filter";
import { PLATFORM_LABEL } from "@/lib/platform-filter";
import { CHANNEL_LABEL } from "@/lib/post-labels";
import { AI_POST_CHANNELS, CAPTION_STORAGE_MAX, CHANNEL_IMAGES, channelForTick, counterMaxFor, POST_TICKS, postedLength, REEL_POST_CHANNEL, tickOfChannel, VIDEO_POST_CHANNELS, WRITTEN_POST_CHANNELS, writtenPostProblem, type PostTick, type WrittenPostChannel } from "@/shared";

/**
 * What New post does with a choice: "ai" the Creator drafts it from a product photo (the server's NewPostInput);
 * "written" the person writes it, for the channels they tick (WrittenPostInput); "reel" they upload a video and write its caption (ReelPostInput, or Facebook's own);
 * "story" is made elsewhere (the mobile app), so the dialog points there instead of creating anything; "youtube" the person picks a video (a Studio reel or an uploaded
 * clip) and writes its title and description (the server's YouTubePostInput).
 */
export type ComposeKind = "ai" | "written" | "reel" | "story" | "youtube";
export type ComposeChoice = { channel: string; label: string; kind: ComposeKind };

/** The choice whose channels are ticked (POST_TICKS): one text, a post on each. */
export const WRITTEN = "WRITTEN";

const choice = (channel: string, kind: ComposeKind): ComposeChoice => ({ channel, label: CHANNEL_LABEL[channel] ?? channel, kind });
/** Every choice, in the order the dialog lists them. */
export const COMPOSE_CHOICES: readonly ComposeChoice[] = [
  ...AI_POST_CHANNELS.map((c) => choice(c, "ai")),
  { channel: WRITTEN, label: `Write it yourself (${POST_TICKS.map((t) => PLATFORM_LABEL[t]).join(", ")})`, kind: "written" },
  choice(REEL_POST_CHANNEL, "reel"),
  choice("FACEBOOK_REEL", "reel"),
  choice("INSTAGRAM_STORY", "story"),
  ...VIDEO_POST_CHANNELS.map((c) => choice(c, "youtube")),
];

export const isWrittenChannel = (channel: string): channel is (typeof WRITTEN_POST_CHANNELS)[number] => (WRITTEN_POST_CHANNELS as readonly string[]).includes(channel);

/**
 * The choices New post offers for a calendar's channel filter (cf_channel: a channel or a group), in the dialog's order;
 * no filter, or one New post knows nothing of, offers every choice. The first is where the dialog starts.
 * `facebookReels`: the server makes Facebook Reels here (its content list says so); without it none is offered.
 */
export function composeChoices(filter?: string, facebookReels = false): readonly ComposeChoice[] {
  const all = facebookReels ? COMPOSE_CHOICES : COMPOSE_CHOICES.filter((c) => c.channel !== "FACEBOOK_REEL");
  if (!filter) return all;
  const wanted = channelsOf(filter);
  const mine = all.filter((c) => (c.channel === WRITTEN ? startTicks(filter).length > 0 : wanted.includes(c.channel)));
  return mine.length ? mine : all;
}
/** The channels ticked when the dialog opens on a channel's calendar (Instagram on Instagram's own, though its AI post comes first); none without a filter. */
export const startTicks = (filter?: string): PostTick[] => (filter === "instagram" ? ["instagram"] : filter ? channelsOf(filter).filter(isWrittenChannel).flatMap((c) => tickOfChannel(c) ?? []) : []);

/** "Instagram, Facebook and X". */
export const ticksText = (ticks: readonly PostTick[]): string => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(ticks.map((t) => PLATFORM_LABEL[t]));

/** addChannel's answer for a Facebook Reel. `needsClip`: it was made without its video, and why. */
export type MadeReel = { id: string; repeated?: boolean; needsClip?: string };
/** Said when a Facebook Reel was made without its video: the server's reason, after ours. */
export const facebookReelWaits = (needsClip: string): string => `The Facebook Reel is waiting: ${needsClip[0]!.toLowerCase()}${needsClip.slice(1)}${needsClip.endsWith(".") ? "" : "."}`;

type Board = { id: string; name: string };
/** The Pinterest accounts with their boards (null: that account's couldn't be loaded). undefined: being read; null: couldn't be read. */
export type PinAccounts = { id: string; name: string; boards: Board[] | null }[] | null | undefined;
export type PinDraft = { title: string; link: string; board: Board | null };
export const EMPTY_PIN: PinDraft = { title: "", link: "", board: null };

/**
 * What a channel has of its own. `text`: its own version (absent: it follows the shared text). `before`: its own text
 * before Shorten, for Undo (null: it followed the shared one). `off`: the pictures taken off it (absent: none). Those,
 * not the ones kept, so a picture added or swapped later goes to every channel (owner, 2026-12-18).
 */
export type OwnDraft = { text?: string; before?: string | null; off?: readonly string[] };
export type WrittenDraft = { text: string; /** The pictures' keys, in posting order. */ photos: readonly string[]; own: Partial<Record<PostTick, OwnDraft>>; pin: PinDraft };
export const emptyWritten = (): WrittenDraft => ({ text: "", photos: [], own: {}, pin: EMPTY_PIN });

export const textFor = (d: WrittenDraft, t: PostTick): string => d.own[t]?.text ?? d.text;
export function keysFor(d: WrittenDraft, t: PostTick): readonly string[] {
  const off = d.own[t]?.off;
  return off ? d.photos.filter((k) => !off.includes(k)) : d.photos;
}
export const channelFor = (d: WrittenDraft, t: PostTick): WrittenPostChannel => channelForTick(t, keysFor(d, t).length);
/** The most pictures a post on the channel takes (Instagram's: a carousel's). */
export const mostPictures = (t: PostTick): number => CHANNEL_IMAGES[channelForTick(t, 2)][1];
/** Why a picture can't go on the channel, or null. */
export const pictureRefusal = (t: PostTick, key: string): string | null => picturesProblem(channelForTick(t, 1), [key], []);

const withOwn = (d: WrittenDraft, t: PostTick, own: OwnDraft): WrittenDraft => ({ ...d, own: { ...d.own, [t]: own } });
/** Typed in a channel's own field: from now on it no longer follows the shared text. */
export const editOwn = (d: WrittenDraft, t: PostTick, text: string): WrittenDraft => withOwn(d, t, { ...d.own[t], text });
/** Back to the shared text. */
export const followShared = (d: WrittenDraft, t: PostTick): WrittenDraft => withOwn(d, t, { off: d.own[t]?.off });
export const takeShortened = (d: WrittenDraft, t: PostTick, text: string): WrittenDraft => withOwn(d, t, { ...d.own[t], text, before: d.own[t]?.text ?? null });
export const undoShortened = (d: WrittenDraft, t: PostTick): WrittenDraft => withOwn(d, t, { off: d.own[t]?.off, text: d.own[t]?.before ?? undefined });
/** The channel keeps these of the pictures (undefined: all of them). */
export function keepPictures(d: WrittenDraft, t: PostTick, keys: readonly string[] = d.photos): WrittenDraft {
  const off = d.photos.filter((k) => !keys.includes(k));
  return withOwn(d, t, { ...d.own[t], off: off.length ? off : undefined });
}
/** The post's pictures changed. One removed from the post is forgotten everywhere: added again, it is a new picture. */
export const withPhotos = (d: WrittenDraft, photos: readonly string[]): WrittenDraft => ({
  ...d, photos,
  own: Object.fromEntries(Object.entries(d.own).map(([t, own]) => {
    const off = own.off?.filter((k) => photos.includes(k));
    return [t, { ...own, off: off?.length ? off : undefined }];
  })),
});
/** Said wherever the post is saved, not only on the channel's tab: these would go out without any of the post's pictures. Null when none does. */
export function noPicturesNote(d: WrittenDraft, ticks: readonly PostTick[]): string | null {
  const bare = ticks.filter((t) => d.photos.length > 0 && !keysFor(d, t).length && CHANNEL_IMAGES[channelFor(d, t)][0] === 0);
  return bare.length ? `No picture goes to ${ticksText(bare)}: the ones left were taken off there.` : null;
}
/** The channel can't take all the pictures, or a choice was made: its tab asks which to keep. Nothing is left out by itself. */
export const asksPictures = (d: WrittenDraft, t: PostTick): boolean => !!d.own[t]?.off || d.photos.length > mostPictures(t) || d.photos.some((k) => pictureRefusal(t, k));

/** Shorten is offered: past the channel's length (on X its 280, though more may be saved), and no more than the server reads. */
export function canShorten(channel: string, text: string): boolean {
  const t = text.trim();
  return postedLength(channel, t) > counterMaxFor(channel, 0) && t.length <= CAPTION_STORAGE_MAX;
}

/** Why no board can be chosen now, or null. Never stops the post: the board can wait until the pin is scheduled. */
export function boardsProblem(accounts: PinAccounts): string | null {
  if (accounts === undefined) return "Loading the Pinterest boards…";
  if (accounts === null || (accounts.length > 0 && accounts.every((a) => !a.boards))) return "The Pinterest boards couldn’t be loaded.";
  if (!accounts.length) return "No Pinterest account is connected.";
  return accounts.some((a) => a.boards?.length) ? null : "The Pinterest account has no boards yet.";
}

/** Why a channel's post can't be saved as it stands, or null: the server's own checks. */
export function tickProblem(d: WrittenDraft, t: PostTick): string | null {
  const keys = keysFor(d, t);
  const channel = channelFor(d, t);
  return writtenPostProblem(channel, { text: textFor(d, t), pinTitle: d.pin.title, pinLink: d.pin.link, photos: keys.length }) ?? picturesProblem(channel, keys, []);
}

/** What the server is sent for a channel, the same in a first post and an addChannel. */
const content = (d: WrittenDraft, t: PostTick) => ({
  text: textFor(d, t).trim(),
  ...(t === "pinterest" ? { pinTitle: d.pin.title.trim(), ...(d.pin.link.trim() ? { pinLink: d.pin.link.trim() } : {}), ...(d.pin.board ? { board: d.pin.board } : {}) } : {}),
  photoKeys: [...keysFor(d, t)],
});
export const addChannelBody = (d: WrittenDraft, t: PostTick) => ({ action: "addChannel" as const, tick: t, ...content(d, t) });
/** A channel would be sent the same from both: what was said about its last try still holds. */
export const sameContent = (a: WrittenDraft, b: WrittenDraft, t: PostTick): boolean => JSON.stringify(content(a, t)) === JSON.stringify(content(b, t));

/** A channel's saved post. `differs`: the server had it already, so what was typed since isn't in it. */
export type SavedPost = { id: string; differs: boolean };
export type Saved = Partial<Record<PostTick, SavedPost>>;
/** The channels sent without a clear answer, with what was sent: the server may have saved them. */
export type Unsure = Partial<Record<PostTick, string>>;
/** Fixed for one opening of the dialog, so a retry finds the posts already made: a request id per channel, and the group's id. */
export type SaveIds = { group: string; request: Record<PostTick, string> };
export const newSaveIds = (): SaveIds => ({ group: crypto.randomUUID(), request: Object.fromEntries(POST_TICKS.map((t) => [t, crypto.randomUUID()])) as Record<PostTick, string> });

/** The ticked channels by what is known of their posts; `maybe` also has those unticked since, whose post may be there all the same. */
export const standings = (ticks: readonly PostTick[], saved: Saved, unsure: Unsure) => ({
  done: ticks.filter((t) => saved[t]),
  maybe: POST_TICKS.filter((t) => !saved[t] && t in unsure),
  not: ticks.filter((t) => !saved[t] && !(t in unsure)),
});

/** New post closed before every channel was saved: what is, what may be and what isn't. Null when nothing was saved or left open. */
export function closingNote(ticks: readonly PostTick[], saved: Saved, unsure: Unsure): { title: string; detail: string } | null {
  const { done, maybe, not } = standings(ticks, saved, unsure);
  if (!done.length && !maybe.length) return null;
  const known = [done.length && `saved on ${ticksText(done)}`, not.length && `not on ${ticksText(not)}`].filter(Boolean).join(", ");
  return {
    title: [maybe.length && `${ticksText(maybe)} may have been saved`, known && known[0]!.toUpperCase() + known.slice(1)].filter(Boolean).join(". "),
    detail: [maybe.length && `Check the calendar for ${ticksText(maybe)} before you write it again.`, done.length && not.length && "To add the rest, open the saved post and press Edit, then Add channel."].filter(Boolean).join(" "),
  };
}

/**
 * Saves a post per ticked channel, one after another: the first with the group's id, the others added to it. `saved`
 * ones are never sent again. Without the first there is nothing to add to, and without a connection the rest fail too, so
 * both stop it; any other refusal leaves the next channel its turn. `unsure`: what was sent when no clear answer came (it
 * may have been saved), kept by the caller between tries: such a channel goes first, under the same id, so it can't be
 * made twice, and one changed since is told apart (`differs`). One unticked since may be there too, so the group is kept for it.
 */
export async function saveChannels({ draft, ticks, saved, ids, unsure, scheduledFor, productId, post }: {
  draft: WrittenDraft; ticks: readonly PostTick[]; saved: Saved; ids: SaveIds; unsure: Unsure; scheduledFor?: string;
  /** The product the posts are for, sent with the first: the server gives the others the same (an older one refuses it there). */
  productId?: string;
  /** Sends to the brand's content (no id) or to a post. */
  post: (id: string | null, body: object) => Promise<{ id: string; repeated?: boolean }>;
}): Promise<{ saved: Saved; failed: Partial<Record<PostTick, string>> }> {
  const now: Saved = { ...saved };
  const failed: Partial<Record<PostTick, string>> = {};
  const todo = ticks.filter((t) => !now[t]).sort((a, b) => Number(b in unsure) - Number(a in unsure));
  for (const t of todo) {
    const first = Object.values(now)[0]?.id ?? null;
    const same = JSON.stringify([content(draft, t), scheduledFor, productId]);
    const body = first ? addChannelBody(draft, t) : { channel: channelFor(draft, t), ...content(draft, t), ...(scheduledFor ? { scheduledFor } : {}), ...(productId ? { productId } : {}), requestId: ids.request[t], ...(ticks.length > 1 || Object.keys(unsure).some((u) => u !== t) ? { group: ids.group } : {}) };
    try {
      const r = await post(first, body);
      // Only addChannel says it was there already; a first post sent again after no answer may have been.
      now[t] = { id: r.id, differs: (r.repeated ?? t in unsure) && unsure[t] !== same };
    } catch (e) {
      const there = e instanceof ApiError && e.code === "group.channelTaken" ? (e.data as { id?: unknown } | undefined)?.id : undefined;
      if (typeof there === "string") {
        now[t] = { id: there, differs: unsure[t] !== same };
        continue;
      }
      failed[t] = errorMessage(e, "Couldn’t save the post. Try again.");
      const noAnswer = !(e instanceof ApiError) || e.status === 0;
      // Tried twice with different text, either may be the one saved: then it always counts as differing.
      if (noAnswer || e.status >= 500) unsure[t] = (unsure[t] ?? same) === same ? same : "";
      if (!first || noAnswer) break;
    }
  }
  return { saved: now, failed };
}
