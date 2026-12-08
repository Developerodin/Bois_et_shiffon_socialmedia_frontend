import type { ContentItem } from "@/components/workspace/content-panels";
import { EDITABLE } from "@/components/workspace/release";

/** The full-page editor's address for a post; the drawer's Open full page leads here when the flag is on. */
export const postEditorHref = (id: string) => `/calendar/${encodeURIComponent(id)}/edit`;

/** The Post Preview's address for a post (`v`: a version, else the latest). */
export const postPreviewHref = (id: string, v?: number) => `/calendar/${encodeURIComponent(id)}/preview${v ? `?v=${v}` : ""}`;

/** The drawer's address for a post: where the editor returns after saving or cancelling. */
export const postDrawerHref = (id: string) => `/calendar?post=${encodeURIComponent(id)}`;

export type EditorRefusal = "permission" | "story" | "studio" | "locked" | null;

/**
 * Why this post can't be edited on the full page, or null when it can. The page checks this itself (a link can be
 * opened by anyone), with the drawer's rule: content.create, not locked, not a story (edited on the phone) or a reel
 * made in Reels (edited there). The server's `edit` action checks again.
 */
export function editorRefusal(item: Pick<ContentItem, "channel" | "status" | "studio">, perms: readonly string[]): EditorRefusal {
  if (!perms.includes("content.create")) return "permission";
  if (item.channel === "INSTAGRAM_STORY") return "story";
  if (item.studio) return "studio";
  // An allow list, the server's (saveDraft): a status not listed (CANCELLED, or one added later) is never offered.
  if (!EDITABLE.includes(item.status)) return "locked";
  return null;
}

/** Whether the drawer offers the full page for a post (the flag on and the editor would take it). */
export const offersFullEditor = (item: Pick<ContentItem, "channel" | "status" | "studio"> | undefined, perms: readonly string[], on: boolean) =>
  on && !!item && editorRefusal(item, perms) === null;

export const REFUSAL_TEXT: Record<Exclude<EditorRefusal, null>, string> = {
  permission: "Your role can't edit posts for this business. Ask a workspace admin for access.",
  story: "Stories are edited on the phone.",
  studio: "This reel was made in Reels. Change its plan, video and caption there.",
  locked: "This post is scheduled, cancelled or already out, so its draft can't change here.",
};
