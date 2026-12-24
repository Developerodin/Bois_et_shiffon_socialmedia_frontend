import type { ContentItem } from "@/components/workspace/content-panels";
import { EDITABLE } from "@/components/workspace/release";
import { isStoryChannel } from "@/lib/post-card";
import { postHref } from "@/lib/workspace-view";

/** Where the full-page editor may say it was opened from, besides the Calendar (the default, no parameter). */
export const EDITOR_FROM = ["overview"] as const;

/**
 * The full-page editor's address for a post; the drawer's Open full page leads here when the flag is on. `from`: the
 * Overview's drawer, so Back, Save and Cancel return there.
 */
export const postEditorHref = (id: string, from?: (typeof EDITOR_FROM)[number]) => `/calendar/${encodeURIComponent(id)}/edit${from ? `?from=${from}` : ""}`;

/** The Post Preview's address for a post (`v`: a version, else the latest). */
export const postPreviewHref = (id: string, v?: number) => `/calendar/${encodeURIComponent(id)}/preview${v ? `?v=${v}` : ""}`;

/** The drawer's address for a post: where the editor returns after saving or cancelling. */
export const postDrawerHref = (id: string) => `/calendar?post=${encodeURIComponent(id)}`;

/**
 * Where the editor returns for a post: the Overview's drawer when opened from there, else the Calendar's. `from` is the
 * raw query value: only the whitelisted literal counts, anything else goes to the Calendar (never an open redirect).
 */
export const editorBack = (id: string, from: unknown) => (from === "overview" ? postHref("/", "", id) : postDrawerHref(id));

/** Where the editor's Back leads for a missing post: the page it was opened from. */
export const editorHome = (from: unknown) => (from === "overview" ? "/" : "/calendar");

export type EditorRefusal = "permission" | "story" | "studio" | "locked" | null;

/**
 * Why this post can't be edited on the full page, or null when it can. The page checks this itself (a link can be
 * opened by anyone), with the drawer's rule: content.create, not locked, not a story (edited on the phone) or a reel
 * made in Reels (edited there). The server's `edit` action checks again.
 */
export function editorRefusal(item: Pick<ContentItem, "channel" | "status" | "studio">, perms: readonly string[]): EditorRefusal {
  if (!perms.includes("content.create")) return "permission";
  if (isStoryChannel(item.channel)) return "story";
  if (item.studio) return "studio";
  // An allow list, the server's (saveDraft): a status not listed (CANCELLED, or one added later) is never offered.
  if (!EDITABLE.includes(item.status)) return "locked";
  return null;
}

/** Whether the drawer offers the full page for a post (the flag on and the editor would take it). */
export const offersFullEditor = (item: Pick<ContentItem, "channel" | "status" | "studio"> | undefined, perms: readonly string[], on: boolean) =>
  on && !!item && editorRefusal(item, perms) === null;

/** Whoever holds this runs the project, so they may approve what they wrote (the server's OWN_WORK_KEY, since 2026-12-16). */
const OWN_WORK_KEY = "project.members.manage";

/**
 * Who can approve the version this person is about to save, in words. Whether anyone else could approve it is known only
 * to the server (ownDraftNeedsOther), so someone who approves but doesn't run the project is told the rule itself.
 */
export function ownApprovalText(perms: readonly string[]): string {
  if (!perms.includes("content.approve")) return "Someone with approval rights approves it.";
  return perms.includes(OWN_WORK_KEY) ? "You can approve it yourself." : "You can approve it yourself only if nobody else can.";
}

/** What the page says instead of the editor; a story has its own words (storyEditText). */
export const REFUSAL_TEXT: Record<Exclude<EditorRefusal, "story" | null>, string> = {
  permission: "Your role can't edit posts for this business. Ask a workspace admin for access.",
  studio: "This reel was made in Reels. Change its plan, video and caption there.",
  locked: "This post is scheduled, cancelled or already out, so its draft can't change here.",
};
