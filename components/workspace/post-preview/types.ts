import type { Tone } from "@/lib/status";
import { accountGone, plannedGone } from "@/components/workspace/release";
import { CHANNEL_PROVIDER } from "@/lib/social-channels";
import { holdMark } from "@/components/workspace/post-review/review-state";
import type { PlatformFields } from "@/shared";

/** The server's Post Preview read (server/services/post-preview.ts): one version, or an unsaved draft. */
export type PreviewState = "approvedCurrent" | "approvedEarlier" | "none";
export type Blocker = { code: string; message: string };
export type PreviewFrame = { n: number; url: string | null; kind: "photo" | "video" | null; headline: string };
export type PreviewView = {
  text: string;
  fields: PlatformFields;
  pictures: { key: string; url: string | null }[];
  video: { url: string | null } | null;
  frames: PreviewFrame[];
  story: { cta: string | null; link: string | null } | null;
  readiness: { ready: boolean; blockers: Blocker[] } | null;
  /** The connected X account has X Premium; null: none, or not an X post. Older servers omit it. */
  premium?: boolean | null;
  timeZone: string | null;
};
export type SavedVersion = PreviewView & { version: number; state: PreviewState; latest: boolean; quality: "PASS" | "WARN" | "BLOCKER" | null; /** A person wrote it: the check is optional. Older servers omit it. */ checkOptional?: boolean };
export type PreviewItem = { id: string; title: string; channel: string; status: string; studio: boolean; scheduledFor: string | null; plannedBoardName: string | null; connectionId: string | null };
export type PreviewResponse = {
  item: PreviewItem;
  brandName: string;
  accounts: { id: string; displayName: string; provider: string }[];
  versions: { version: number; state: PreviewState; /** It is a copy of that older version; older servers omit it. */ from?: number | null }[];
  /** This person may make an older version the main one now; older servers omit it. */
  canMakeMain?: boolean;
  /** Scheduled, going-out or published attempts and the version each carries (absent for an unsaved draft). */
  attempts?: { status: string; at: string; version: number | null }[];
  version?: SavedVersion | null;
  unsaved?: PreviewView;
  /** Booked, and its channel was switched off since: why it won't go out (null: it will); older servers omit it. */
  wontGoOut?: string | null;
  /** This brand posts the channel by hand now; older servers omit it (postedByHand). */
  byHand?: boolean;
};

export type Device = "mobile" | "desktop" | "expanded";

/** What every platform mock gets: the view, who posts it, the device, and the media error path (re-sign once, then a placeholder). */
export type MockProps = {
  view: PreviewView;
  item: PreviewItem;
  /** The account's name as it shows on the platform (the destination account, else the brand). */
  name: string;
  device: Device;
  failed: ReadonlySet<string>;
  onFailed: (key: string) => void;
  /** Bumped when the preview re-signed its links after a failed load: pictures remount with the fresh links. */
  nonce: number;
};

/**
 * The version's label, as the header and panel say it (owner, 2026-12-08: Q1). `versions`: the post's, newest first; an
 * older approved one (the server says so only while nobody sent it back or rejected it later) is on hold, as in the
 * post's history.
 */
export function versionLabel(v: { version: number; state: PreviewState; latest: boolean } | null, unsaved: boolean, versions: PreviewResponse["versions"]): { text: string; tone: Tone } {
  if (unsaved) return { text: "Unsaved", tone: "warn" };
  if (!v) return { text: "No draft", tone: "muted" };
  if (v.state === "approvedCurrent") return { text: "Approved, publishes", tone: "good" };
  const newest = versions[0];
  if (v.state === "approvedEarlier" && newest) return { text: holdMark(v.version, newest.version, newest.state === "approvedCurrent" ? newest.from : null) ?? `Approval kept in v${newest.version}`, tone: "muted" };
  return v.latest ? { text: "Not approved", tone: "info" } : { text: "Older draft, not approved", tone: "muted" };
}

/** Where the Unsaved preview's draft waits for its tab: one key per opening, `?draft=<id>`. */
export const DRAFT_KEY = (id: string) => `sma:preview-draft:${id}`;
export type StoredDraft = { workspaceId: string; brandId: string; postId: string; baseVersion: number; channel: string; body: Record<string, unknown>; savedAt: string };

/**
 * The stored draft, if it is one and belongs to this route's post (workspace, brand and post must all match), else null.
 * The server checks the body again (the edit action's limits) and signs only this brand's keys.
 */
export function readDraft(raw: string | null, route: { workspaceId: string; brandId: string; postId: string }): StoredDraft | null {
  if (!raw) return null;
  let d: unknown;
  try {
    d = JSON.parse(raw);
  } catch {
    return null;
  }
  const o = d as Partial<StoredDraft> | null;
  if (!o || typeof o !== "object") return null;
  if (o.workspaceId !== route.workspaceId || o.brandId !== route.brandId || o.postId !== route.postId) return null;
  if (typeof o.baseVersion !== "number" || typeof o.channel !== "string" || typeof o.savedAt !== "string" || !o.body || typeof o.body !== "object" || Array.isArray(o.body)) return null;
  return o as StoredDraft;
}

/**
 * Why this version can't publish yet, in the server's words: none once scheduled or
 * out (the server then says "cancel it first"), and neither waiting for approval nor posting by hand is a fault.
 */
export function publishBlockers({ item, accounts, byHand, attempts }: Pick<PreviewResponse, "item" | "accounts" | "byHand" | "attempts">, view: Pick<PreviewView, "readiness"> | null | undefined): Blocker[] {
  if (item.status === "SCHEDULED" || item.status === "PUBLISHED" || !view?.readiness) return [];
  const said = view.readiness.blockers.filter((b) => b.code !== "approval" && b.code !== "manual");
  // The server judges whether any account can take it; the publish form also waits for a choice when its own can't (not once it is on its way or out).
  // Of several Pinterest accounts it takes the one that has the planned board, which isn't known here (plannedAccount).
  const byBoard = item.channel === "PINTEREST_PIN" && !!item.plannedBoardName && accounts.length > 1;
  const gone = !byHand && !byBoard && !attempts?.length && plannedGone(accounts, item.connectionId, CHANNEL_PROVIDER[item.channel]) && !said.some((b) => b.code === "connect" || b.code === "account" || b.code === "off");
  return gone ? [...said, { code: "connect", message: accountGone(CHANNEL_PROVIDER[item.channel]) }] : said;
}
