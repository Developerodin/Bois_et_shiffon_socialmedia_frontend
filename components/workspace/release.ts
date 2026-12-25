import { NOT_YET } from "@/lib/social-channels";
import { CHANNEL_SPEC, EDITABLE_STATUSES, postedLength, type SpecChannel } from "@/shared";

/**
 * The calls that publish a version, in order. The server accepts an approval only while the status is
 * AWAITING_APPROVAL, so any other status publishes alone (a failed publish followed by a re-read only publishes).
 * `noAutoPublish`: the approval must not book a post of its own; the publish call below it does that.
 * `seenScheduledFor`: the planned date the panel showed (null: none), which every approval sends (the server refuses one
 * without it, and one whose date changed since).
 */
export function publishCalls(version: number, status: string, body: Record<string, unknown>, packageHash: string | null | undefined, seenScheduledFor: string | null): Record<string, unknown>[] {
  const publish = { action: "publish", version, ...body };
  return status === "AWAITING_APPROVAL" ? [decideCall({ version, packageHash }, "APPROVED", undefined, { noAutoPublish: true, seenScheduledFor }), publish] : [publish];
}

/**
 * The board the schedule step should show, or null to keep `current`. It starts on the planned board when the chosen
 * account lists it (with none planned, the first board), and moves to a plan that changed since `seen` (the plan last
 * applied), so a plan set while the form is open shows there once; after that the person's own pick stands. "" when the
 * account doesn't list the planned board: the person chooses, the pin never starts on a board nobody planned.
 */
export function boardChoice(boards: readonly { id: string }[], current: string, planned: string | null, seen: string | null): string | null {
  if (!boards.length) return null;
  const plannedListed = planned !== null && boards.some((b) => b.id === planned);
  if (plannedListed && seen !== planned) return planned;
  if (boards.some((b) => b.id === current)) return null;
  if (planned !== null && !plannedListed) return current ? "" : null;
  return plannedListed ? planned : boards[0].id;
}

/**
 * Of a workflow with several accounts on the post's network: the account this copy is for (null: draft only, or not
 * shown to this person) and whether it works now. Absent for any other post.
 */
export type CopyFor = { account: string | null; draftOnly: boolean; ready: boolean };
/** Why nothing publishes this copy on its own, for the approver and whoever schedules it; null when its account works. */
export const copyNote = (c: CopyFor | undefined): string | null =>
  !c || c.ready ? null : c.draftOnly ? "This post is draft only: nothing publishes it on its own." : `This post is for ${c.account ?? "an account"}, which needs reconnecting: it won't go out on its own.`;

/** LinkedIn and X: their posts go out only from the account they name, and by hand while none is connected. */
export const namesAccount = (provider: string | null | undefined): provider is string => !!provider && provider in NOT_YET;

/** The post names an account that can't take it now (it needs reconnecting, or was disconnected). `provider`: none, nothing publishes it. */
export const plannedGone = (accounts: readonly { id: string }[], planned: string | null | undefined, provider: string | null | undefined): boolean =>
  !!provider && !!planned && !accounts.some((a) => a.id === planned);
/** What the network calls it. */
export const accountWord = (provider: string | null | undefined) => (provider === "LINKEDIN" ? "Page" : "account");
/** `booked`: it was last booked on that account, not only planned for it. */
export const accountGone = (provider: string | null | undefined, booked = false) => `The ${accountWord(provider)} this post was ${booked ? "last booked on" : "planned for"} needs reconnecting or was disconnected. Choose the ${accountWord(provider)} to post from.`;
/** Every account of this LinkedIn or X post's business needs reconnecting (without any it is by hand), so there is no form to schedule it with. */
export const accountsBroken = (d: { requirements?: { provider: string | null }; readiness?: { blockers: readonly { code: string }[] } }): boolean =>
  namesAccount(d.requirements?.provider) && !!d.readiness?.blockers.some((b) => b.code === "connect");

/**
 * The account the schedule step starts on: the one a workflow planned the post for while it is listed (active), else
 * the first, as before. None for a copy whose own account can't take it while other accounts have their own copies
 * (CopyFor): starting on one of theirs would post it there twice. Nor for a post whose account is broken or gone
 * (plannedGone): the person picks another. Nor for a LinkedIn or X post that names none while there are several (owner, 2026-12-18).
 * The server checks whichever is chosen.
 */
export function defaultAccount(accounts: readonly { id: string }[], planned: string | null | undefined, copyFor?: CopyFor, provider?: string | null): string {
  if ((copyFor && !copyFor.ready) || plannedGone(accounts, planned, provider) || (namesAccount(provider) && !planned && accounts.length > 1)) return "";
  return accounts.find((a) => a.id === planned)?.id ?? accounts[0]?.id ?? "";
}

/**
 * The account a post is planned for, with a pin's planned board counted in: of several Pinterest accounts, the one that
 * lists the board (a pin keeps its board, not the board's account), its own first as accounts can share a board. "" when
 * none does and its own isn't listed, so the person chooses. A copy made for one account (CopyFor) keeps its own.
 */
export function plannedAccount(accounts: readonly { id: string }[], planned: string | null | undefined, board: string | null, boards: Readonly<Record<string, readonly { id: string }[] | null>> | undefined, copyFor?: CopyFor): string | null {
  if (!board || copyFor || accounts.length < 2) return planned ?? null;
  const own = accounts.find((a) => a.id === planned);
  return [...(own ? [own] : []), ...accounts].find((a) => boards?.[a.id]?.some((b) => b.id === board))?.id ?? own?.id ?? "";
}

/** What the publish form knows when it decides whether Publish can be pressed. */
export type PublishCheck = {
  needsBoard: boolean;
  /** undefined while loading, null when Pinterest couldn't be read. */
  boards: readonly unknown[] | null | undefined;
  boardId: string;
  uploading: boolean;
  imageCount: number;
  minImages: number;
  maxImages: number;
  allHttps: boolean;
  /** A non-Studio reel whose draft names no video: one is added as a new draft (videoEdit), never at publish time. */
  noVideo?: boolean;
  later: boolean;
  /** datetime-local value, "" when none. */
  runAt: string;
  now: Date;
  /** Pictures added to a draft whose pictures are fixed: they make a new draft, so this one can't publish them. */
  photosAdded?: boolean;
  /** Pictures a draft that fixes its pictures lacks (photoShortfall): they can only come as a new draft. */
  shortBy?: number;
};

/** Why Publish is disabled, as a sentence shown under it, or null when it can be pressed. The first reason wins. */
export function publishBlocker(c: PublishCheck): string | null {
  if (c.needsBoard && !c.boardId) {
    if (c.boards === undefined) return "Loading boards from Pinterest…";
    if (c.boards === null) return "Boards couldn't be loaded from Pinterest.";
    if (!c.boards.length) return "This account has no boards yet: create one below.";
    return "Choose a board.";
  }
  if (c.uploading) return "Wait for the upload to finish.";
  if (c.noVideo) return "This reel has no video yet. Choose one above: it makes a new draft that needs approval before it can publish.";
  if (c.photosAdded) return "Save the added pictures first. The new draft needs approval before it can publish.";
  if (c.shortBy) return c.minImages > 1 ? `This carousel needs ${c.shortBy} more picture${c.shortBy === 1 ? "" : "s"}. Add them above as a new draft.` : "This post needs a picture. Add it above as a new draft.";
  if (c.imageCount < c.minImages) return c.minImages > 1 ? `Add at least ${c.minImages} images.` : "Add an image.";
  if (c.imageCount > c.maxImages) return c.maxImages ? `Use at most ${c.maxImages} image${c.maxImages === 1 ? "" : "s"}.` : "Reels take a video, not images.";
  if (!c.allHttps) return "Image links must start with https://.";
  if (c.later && !c.runAt) return "Pick a date and time.";
  if (c.later && new Date(c.runAt).getTime() <= c.now.getTime()) return "Pick a time in the future.";
  return null;
}

type Board = { id: string; name: string };

/**
 * An account's boards as the form lists them: the server's list (undefined while loading, null when it couldn't load)
 * plus boards made in the form, each once. A board made here always shows, even when Pinterest's list didn't load.
 */
export function mergeBoards(served: readonly Board[] | null | undefined, made: readonly Board[]): readonly Board[] | null | undefined {
  if (!made.length) return served;
  return [...(served ?? []), ...made.filter((b, i) => !served?.some((x) => x.id === b.id) && made.findIndex((x) => x.id === b.id) === i)];
}

/**
 * How many pictures the approved draft (its photoKeys, none when it names none) is short of the channel's minimum, or
 * 0. Only its own pictures can go out, so the rest are added as a new draft (addPhotosEdit), never with this approval.
 */
export function photoShortfall(c: { photoCount: number; minImages: number; maxImages: number }): number {
  return c.maxImages > 0 && c.photoCount < c.minImages ? c.minImages - c.photoCount : 0;
}

type DraftBody = { hook: string; caption: string; hashtags: string[]; slides: string[]; script: string[]; pinTitle: string; altText: string; photoKeys?: string[] };

/**
 * The edit call that adds pictures to the latest draft: the same "edit" a person's save sends (a new version, back to
 * the quality check, the old approval no longer holding), with every field the editor sends kept as it is. The pin
 * link and YouTube settings are left out, so the server keeps the version's own; the text is unchanged, so the
 * server keeps the Creator's claims to confirm too (saveDraft drops them only when the text changes).
 * With `provider`, the draft's pictures that channel can't post come off (Instagram: the non-JPEGs): the room to add is
 * counted from the usable ones, and the server takes at most 10 keys on a draft.
 */
export function addPhotosEdit(version: number, body: DraftBody, added: readonly string[], provider?: string | null) {
  const own = usablePhotos(provider, (body.photoKeys ?? []).map((key) => ({ key }))).map((p) => p.key);
  return photosEdit(version, body, [...new Set([...own, ...added])]);
}

/**
 * The edit call that takes the picture `key` off draft `version`: its pictures in order, minus that one, as the same
 * "edit" addPhotosEdit sends (a new version, Quality and approval again). By key, not position, so a reordered draft
 * never loses another picture; a stale `version` is refused by the server (409). The server logs the removal and, on
 * a carousel, drops the picture's slide note with it (the notes are sent back unchanged, so the server does it).
 */
export function removePhotoEdit(version: number, body: DraftBody, key: string) {
  return photosEdit(version, body, (body.photoKeys ?? []).filter((k) => k !== key));
}

/**
 * The edit call that sets the draft's alt text (the drawer's alt-text field): the same "edit" a person's save sends, every
 * other text field kept, so it makes a new version that goes through Quality and needs approval again. "" clears it.
 * Pictures, the pin link and YouTube settings are left out: the server keeps the version's own.
 */
export function altTextEdit(version: number, body: DraftBody, altText: string) {
  const { hook, caption, hashtags, slides, script, pinTitle } = body;
  return { action: "edit", version, body: { hook, caption, hashtags, slides, script, pinTitle, altText } };
}

/**
 * The edit call that replaces the whole posted text (a text shortened to post): it already holds the hashtags, so the
 * draft's own list goes, or they would post twice. Everything else is kept, as altTextEdit does.
 */
export function postedTextEdit(version: number, body: DraftBody, text: string) {
  const { hook, slides, script, pinTitle, altText } = body;
  return { action: "edit", version, body: { hook, caption: text.trim(), hashtags: [], slides, script, pinTitle, altText } };
}

function photosEdit(version: number, body: DraftBody, photoKeys: string[]) {
  const { hook, caption, hashtags, slides, script, pinTitle, altText } = body;
  return { action: "edit", version, body: { hook, caption, hashtags, slides, script, pinTitle, altText, photoKeys } };
}

/**
 * The edit call that puts a verified clip (its kept key) on a non-Studio reel's latest draft: the same "edit" a
 * person's save sends, every text field kept, so it makes a new version that goes through Quality and needs approval
 * again. Pictures, the pin link and YouTube settings are left out: the server keeps the version's own.
 */
export function videoEdit(version: number, body: DraftBody, videoKey: string) {
  const { hook, caption, hashtags, slides, script, pinTitle, altText } = body;
  return { action: "edit", version, body: { hook, caption, hashtags, slides, script, pinTitle, altText, videoKey } };
}

/** The draft's pictures a channel can post: Instagram takes JPEG only, so a PNG on the draft isn't offered there. */
export function usablePhotos<P extends { key: string }>(provider: string | null | undefined, photos: readonly P[]): readonly P[] {
  return provider === "INSTAGRAM" ? photos.filter((p) => /\.jpe?g$/i.test(p.key)) : photos;
}

/**
 * The draft's own picture keys counted for the shortfall: all of them (the cap on what can be added) and those this
 * channel can post. Counted from the keys, not the signed previews, so a preview that failed to sign isn't "has 0".
 */
export function draftPictureCount(provider: string | null | undefined, keys: readonly string[]): { all: number; usable: number } {
  return { all: keys.length, usable: usablePhotos(provider, keys.map((key) => ({ key }))).length };
}

/** Why the added pictures can't be saved yet (more than the channel takes with the draft's own), or null. */
export function addedTooMany(maxImages: number, draftCount: number, added: number): string | null {
  const room = Math.max(0, maxImages - draftCount);
  return added > room ? `This channel takes at most ${maxImages} pictures and the draft has ${draftCount}: remove ${added - room}.` : null;
}

/** Files Instagram can't take (it accepts JPEG only), refused before anything uploads. */
export function nonJpeg(provider: string | null | undefined, files: readonly { type: string }[]): boolean {
  return provider === "INSTAGRAM" && files.some((f) => f.type !== "image/jpeg");
}

/** Statuses a draft can still be edited at (the server's EDITABLE, shared): pictures and a reel's video are changed as an edit. */
export const EDITABLE = EDITABLE_STATUSES;

/** The draft ApproveForm pinned when it mounted (or at the last "Show vN"): every decision is sent for it, not the latest. */
export type ApprovalPin = { version: number; packageHash?: string | null };

/**
 * The newer version is this person's own save from the drawer (alt text, pictures) made right on top of the pinned
 * draft (`ownSaveFrom`, the version it was saved against): the approve form moves its pin to it, as it would show it
 * anyway, instead of asking them to look at their own change. A version anyone else saved still waits for Show.
 * On purpose it skips afterShow: nothing new to read, so the typed note and choices stay as they are.
 * Depends on the server: every edit path refuses a stale base version (saveDraft's 409), so the version right after
 * the one this person saved against is theirs.
 */
export const ownSaveOnPin = (pin: ApprovalPin, latest: ApprovalPin, ownSaveFrom: number | null | undefined) =>
  ownSaveFrom != null && pin.version === ownSaveFrom && latest.version === ownSaveFrom + 1;

/**
 * The version that arrived after the pin while the form stayed open (a poll can skip the DRAFT_REVIEW step that would
 * otherwise close it), or null. Approve stays off until the person shows it and so re-pins.
 */
export function arrivedSince(pin: ApprovalPin, latest: ApprovalPin): number | null {
  const changed = latest.version !== pin.version || (!!pin.packageHash && !!latest.packageHash && latest.packageHash !== pin.packageHash);
  return changed ? latest.version : null;
}

/**
 * Whether "Keep this video" holds for the pinned draft: only when it was ticked for that same draft (`keptFor`). The
 * approve form stays mounted when a newer version arrives (so its "vN arrived" banner can show), so a tick given for
 * one draft's video must never count for another's.
 */
export const keepsVideo = (keptFor: ApprovalPin | null, pin: ApprovalPin) => keptFor !== null && arrivedSince(keptFor, pin) === null;

/** The note an approver starts with: what only a rewrite fixes (a wrong price, a changed or withdrawn offer). */
export const issueNote = (issues: readonly { refuses: boolean; overridable: boolean; message: string }[]) =>
  issues.filter((i) => i.refuses && !i.overridable).map((i) => i.message).join("\n");

/**
 * ApproveForm's state once "Show vN" pins the newly shown draft. A note the person typed is kept (owner, 2026-12-04:
 * typed text is never lost); an empty or untouched note restarts from the new draft's issues. The unsaved check compares
 * against the new prefill either way. "Suggest another product"
 * goes back to its default, "Keep this video" is cleared, and an armed "Confirm: reject" is disarmed so one click
 * can't reject a draft the person only just saw.
 */
export function afterShow(
  issues: readonly { refuses: boolean; overridable: boolean; message: string }[],
  current: { note: string; startNote: string } = { note: "", startNote: "" },
) {
  const startNote = issueNote(issues);
  // "Typed" means what the unsaved check means: not empty and not the prefill it started from.
  const typed = current.note.trim() !== "" && current.note !== current.startNote;
  return { startNote, note: typed ? current.note : startNote, switchPick: null, keptFor: null, confirmReject: false };
}

/** Readiness codes the server also refuses an approval for (decide), whoever wrote the draft and whatever is overridden. */
const STOPS_APPROVAL = ["noVideo", "videoUnfit", "youtube", "textOver", "hashtagsOver", "pinTitleOver", "altTextOver", "tooManyPictures"];
/**
 * Why nobody can approve this draft as it is, not even anyway, or null. Readiness says most of it (the server's words).
 * It names no text limit for a channel posted by hand (LinkedIn and X without an account) and never an empty caption: those are judged here.
 * A studio reel and a story have their own checks. `caption`, `channel`: undefined when the parent has no draft row.
 */
export function approvalStop(d: { requirements: { provider: string | null; needsVideo: boolean; studio?: boolean; frames?: unknown }; hasVideo?: boolean; readiness?: { blockers: readonly { code: string; message: string }[] }; posted?: { text: string } | null }, channel: string | undefined, caption: string | undefined): string | null {
  const { provider, needsVideo, studio, frames } = d.requirements;
  if (studio || frames) return null;
  if (provider !== "YOUTUBE") {
    if (needsVideo && d.hasVideo === false) return "This reel has no video yet. Add it first.";
    if (caption !== undefined && !caption.trim()) return "The caption is empty. Edit the post first.";
  }
  const said = d.readiness?.blockers.find((b) => STOPS_APPROVAL.includes(b.code))?.message;
  if (said) return said.endsWith(".") ? said : `${said}.`;
  const max = !provider && channel ? CHANNEL_SPEC[channel as SpecChannel]?.text.max : null;
  return max && d.posted && postedLength(channel!, d.posted.text) > max ? `The text is over this channel's ${max}-character limit.` : null;
}

/** What a save that keeps the words leads to: an agent's draft is checked again, a person's goes to approval. */
export const afterSave = (checkOptional?: boolean) => (checkOptional ? "it needs approval again" : "it goes through the quality check and needs approval again");

/** decide's fields for a pin: its version and, when the server listed one, its packageHash (the server refuses another draft's, "approval.stale"). */
export const pinFields = (pin: ApprovalPin) => ({ version: pin.version, ...(pin.packageHash ? { packageHash: pin.packageHash } : {}) });

/**
 * The decide call for a pin: every decision the web makes goes through here, so it always names the pinned version
 * and, when the post was listed with one (the server lists it for every draft), its packageHash. The server keeps the
 * hash optional only for the phone, which doesn't send it yet.
 */
export function decideCall(pin: ApprovalPin, verdict: "APPROVED" | "CHANGES_REQUESTED" | "REJECTED", note: string | undefined, extra: Record<string, unknown> = {}) {
  return { action: "decide", verdict, ...(note !== undefined ? { note } : {}), ...extra, ...pinFields(pin) };
}

/**
 * Why a decision on `pin` must wait (a newer draft arrived after the form opened), or null. Approve-then-publish checks
 * it again when pressed, so a press racing the poll can't send the old draft's approval.
 */
export function heldFor(pin: ApprovalPin, latest: ApprovalPin): string | null {
  const arrived = arrivedSince(pin, latest);
  return arrived === null ? null : `v${arrived} arrived while you were reviewing v${pin.version}. Show it, then publish.`;
}
