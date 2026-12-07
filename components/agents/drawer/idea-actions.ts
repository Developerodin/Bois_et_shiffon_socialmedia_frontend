import type { IdeaStatus, IdeaTab } from "@/shared";
import { addDays, zoneDay } from "@/lib/zoned-time";
import type { IdeasStatus } from "@/lib/ideas-filter";

/*
 * Pure helpers for Scout's idea actions (flag scout-ideas): what a card offers, what the server is sent, which cards
 * leave the list, Undo, the Plan gate and its post count, and the list's keys. Type-only and pure imports, so they load
 * in node tests. The server side: server/content/idea-lifecycle.ts (scout-lifecycle), whose transition table these follow.
 */

export type IdeaActionKey = "shortlist" | "restore" | "archive" | "dismiss" | "snooze";
/** Snooze until: tomorrow / next week (09:00 brand time, worked out by the server) or a brand-local day YYYY-MM-DD. */
export type SnoozeUntil = "tomorrow" | "next_week" | string;
/** The lifecycle's action body, for PATCH opportunities/:id and POST opportunities/bulk (with `ids`). */
export type IdeaActionBody =
  | { action: "shortlist" }
  | { action: "restore" }
  | { action: "archive" }
  | { action: "dismiss"; reason?: string }
  | { action: "snooze"; until: SnoozeUntil };

/** What a row needs here: the paged list's fields (server/content/opportunity-list.ts IdeaRow), loosely. */
export type IdeaLike = {
  id: string;
  status: IdeaStatus;
  inWorkflow?: boolean;
  channels: readonly string[];
  snoozedUntil?: string | null;
  validUntil?: string | null;
  dismissReason?: string | null;
};

/** The status an action moves an idea to (the lifecycle's TARGET). */
export const ACTION_TARGET: Record<IdeaActionKey, IdeaStatus> = { shortlist: "SHORTLISTED", restore: "NEW", dismiss: "DISMISSED", snooze: "SNOOZED", archive: "ARCHIVED" };
/** The legacy PATCH `{ status }` each status button sent before the lifecycle (flag off), as an action. */
export const LEGACY_ACTION = { NEW: "restore", SHORTLISTED: "shortlist", DISMISSED: "dismiss" } as const satisfies Record<string, IdeaActionKey>;

/**
 * How a card reads an idea, which is not always its status: a snooze whose day came is To review; an open idea past
 * its window is History and can only be dismissed or archived (the server refuses to revive it). `actions`: what the
 * person may do, in the card's order (Keep as is is `restore` on an idea asking for a re-check).
 */
export type IdeaView = { kind: "planned" | "held" | "review" | "refresh" | "snoozed" | "shortlisted" | "dismissed" | "archived" | "expired"; actions: IdeaActionKey[] };
export function ideaView(o: Pick<IdeaLike, "status" | "inWorkflow" | "snoozedUntil" | "validUntil">, now: number): IdeaView {
  if (o.status === "PLANNED") return { kind: "planned", actions: [] };
  if (o.inWorkflow) return { kind: "held", actions: [] };
  const passed = !!o.validUntil && Date.parse(o.validUntil) <= now;
  if (o.status === "EXPIRED" || (passed && o.status !== "DISMISSED" && o.status !== "ARCHIVED")) return { kind: "expired", actions: ["dismiss", "archive"] };
  switch (o.status) {
    case "NEEDS_REFRESH":
      return { kind: "refresh", actions: ["restore", "shortlist", "snooze", "dismiss", "archive"] };
    case "SNOOZED":
      return o.snoozedUntil && Date.parse(o.snoozedUntil) > now
        ? { kind: "snoozed", actions: ["restore", "snooze", "dismiss", "archive"] }
        : { kind: "review", actions: ["shortlist", "snooze", "dismiss", "archive"] };
    case "SHORTLISTED":
      return { kind: "shortlisted", actions: ["restore", "snooze", "dismiss", "archive"] };
    case "DISMISSED":
      return { kind: "dismissed", actions: ["restore", "shortlist", "archive"] };
    case "ARCHIVED":
      return { kind: "archived", actions: ["restore", "shortlist", "dismiss"] };
    default:
      return { kind: "review", actions: ["shortlist", "snooze", "dismiss", "archive"] };
  }
}

/** The drawer tab an action sends an idea to. */
export const ACTION_TAB: Record<IdeaActionKey, IdeaTab> = { shortlist: "shortlisted", restore: "review", snooze: "snoozed", dismiss: "history", archive: "history" };

/**
 * Whether an action takes the idea out of the list shown (status set `list`), so its card is hidden at once (the
 * list's pending-removed set). The Ideas panel's sets: open = new and shortlisted; all = the four statuses before the
 * lifecycle (a snoozed or archived idea leaves it).
 */
export function leavesList(list: IdeasStatus, action: IdeaActionKey): boolean {
  if (list === "open") return action !== "shortlist" && action !== "restore";
  if (list === "all") return action === "snooze" || action === "archive";
  return ACTION_TAB[action] !== list;
}

/** One of Undo's requests: put these ideas back with this action. */
export type UndoStep = { ids: string[]; body: IdeaActionBody };
/**
 * Undo of an action that moved `changed` (the bulk answer: each id and its status before), as bulk requests in order.
 * Each idea goes back to its own previous status, not to New (plan review M-3):
 * - SNOOZED: snoozed again to its day (the row's snoozedUntil, in the brand zone) while that day is still after
 *   today; else back to review (the snooze would have ended). From Dismissed or Archived a snooze needs a restore first.
 * - DISMISSED: dismissed again with the reason it had, when the row carried it.
 * - NEEDS_REFRESH: back to review (no action returns an idea to "needs a re-check"; it is in To review either way).
 * - EXPIRED and PLANNED: nothing can put them back (`skipped`).
 * An idea already where Undo would put it (Keep as is on a re-check: New either way) needs nothing.
 * Not atomic across steps: a step the server refuses (409) leaves the earlier ones done; the caller says so and reads again.
 */
export function undoSteps(did: IdeaActionKey, changed: readonly { id: string; from: IdeaStatus }[], before: ReadonlyMap<string, Pick<IdeaLike, "snoozedUntil" | "dismissReason">>, zone: string, now: Date): { steps: UndoStep[]; skipped: string[] } {
  const after = ACTION_TARGET[did];
  const today = zoneDay(now, zone);
  const groups = new Map<string, UndoStep>();
  const restoreFirst: string[] = [];
  const skipped: string[] = [];
  const add = (body: IdeaActionBody, id: string) => {
    const key = JSON.stringify(body);
    const g = groups.get(key) ?? { ids: [], body };
    g.ids.push(id);
    groups.set(key, g);
  };
  for (const { id, from } of changed) {
    if (from === "EXPIRED" || from === "PLANNED") {
      skipped.push(id);
      continue;
    }
    if (from === "SNOOZED") {
      const until = before.get(id)?.snoozedUntil;
      const day = until ? zoneDay(new Date(until), zone) : null;
      if (day && day > today) {
        if (after === "DISMISSED" || after === "ARCHIVED") restoreFirst.push(id);
        add({ action: "snooze", until: day }, id);
        continue;
      }
      if (after !== "NEW") add({ action: "restore" }, id);
      continue;
    }
    if (from === "DISMISSED") {
      const reason = before.get(id)?.dismissReason;
      add(reason ? { action: "dismiss", reason } : { action: "dismiss" }, id);
      continue;
    }
    const back: IdeaActionKey = from === "SHORTLISTED" ? "shortlist" : from === "ARCHIVED" ? "archive" : "restore";
    if (ACTION_TARGET[back] !== after) add({ action: back } as IdeaActionBody, id);
  }
  const steps = [...(restoreFirst.length ? [{ ids: restoreFirst, body: { action: "restore" } as IdeaActionBody }] : []), ...groups.values()];
  return { steps, skipped };
}

/** A snooze's day bounds for the date field: tomorrow to 180 days ahead in the brand's zone (the server's SNOOZE_MAX_DAYS). */
export const SNOOZE_MAX_DAYS = 180;
export function snoozeBounds(zone: string, now: Date): { min: string; max: string } {
  const today = zoneDay(now, zone);
  return { min: addDays(today, 1), max: addDays(today, SNOOZE_MAX_DAYS) };
}

/** Plan's gate (plan review I7): a workflow takes MAX_WORKFLOW_IDEAS; above that the button is off and says why. */
export function planGate(selectedPlannable: number, shortlistedFree: number, max: number): { label: string; disabled: boolean; why: string | null } {
  const selected = selectedPlannable > 0;
  const n = selected ? selectedPlannable : shortlistedFree;
  const label = `Plan ${selected ? "selected" : "shortlisted"} (${n})`;
  if (n === 0) return { label, disabled: true, why: null };
  if (n > max) return { label, disabled: true, why: selected ? `A plan takes up to ${max} ideas: unselect ${n - max}.` : `A plan takes up to ${max} ideas: select the ones to plan.` };
  return { label, disabled: false, why: null };
}

/**
 * The post count before Plan (owner, 2026-12-04): the ideas times the channels Scout suggested for them, as an upper
 * bound ("3 ideas × 2 channels = up to 6 posts"), capped at what a workflow writes. The wizard's own review (the
 * destinations ticked there × posts each) is the real count; nothing is planned before it. Null without channels.
 */
export function postPreview(ideas: readonly Pick<IdeaLike, "channels">[], maxPosts: number): string | null {
  if (!ideas.length) return null;
  const channels = new Set(ideas.flatMap((o) => o.channels)).size;
  if (!channels) return null;
  const n = ideas.length;
  const posts = Math.min(n * channels, maxPosts);
  return `${n} ${n === 1 ? "idea" : "ideas"} × ${channels} ${channels === 1 ? "channel" : "channels"} = up to ${posts} ${posts === 1 ? "post" : "posts"}`;
}

/** A list key's meaning. */
export type ListKey = "next" | "prev" | "shortlist" | "dismiss" | "snooze" | "expand" | "select";
const KEYS: Record<string, ListKey> = { ArrowDown: "next", ArrowUp: "prev", s: "shortlist", S: "shortlist", d: "dismiss", D: "dismiss", z: "snooze", Z: "snooze", Enter: "expand", x: "select", X: "select" };
/**
 * The list's keys, on the list container (plan 1d): only when the focused element is a card itself, so a key typed
 * in a field, pressed on a card's button or menu, or composed (IME) never acts; never with Ctrl, Alt or Meta held.
 */
export function listKey(e: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; isComposing?: boolean }, onCard: boolean): ListKey | null {
  if (!onCard || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return null;
  return KEYS[e.key] ?? null;
}

/**
 * What a decision key does on a card that offers `allowed` (its data-idea-actions): S and D act at once; Z opens the
 * card's Snooze menu (Tomorrow / Next week / Pick a date: owner, 2026-12-07), so the person picks the day. Null when the
 * card doesn't offer it (planned, waiting in a workflow, or no content.create).
 */
export function keyDecision(k: "shortlist" | "dismiss" | "snooze", allowed: readonly string[]): { kind: "act"; body: IdeaActionBody } | { kind: "snoozeMenu" } | null {
  if (!allowed.includes(k)) return null;
  return k === "snooze" ? { kind: "snoozeMenu" } : { kind: "act", body: { action: k } };
}

/** "Shortlisted 3 ideas" for the Undo toast. */
export function doneText(action: IdeaActionKey, n: number): string {
  const verb = { shortlist: "Shortlisted", restore: "Moved back to review", dismiss: "Dismissed", snooze: "Snoozed", archive: "Archived" }[action];
  return `${verb} ${n} ${n === 1 ? "idea" : "ideas"}`;
}

/** The ids a refused request names (the problem body's `ids`, a 404 or 409 from the lifecycle routes). */
export const problemIds = (data: unknown): string[] =>
  data && typeof data === "object" && Array.isArray((data as { ids?: unknown }).ids) ? (data as { ids: unknown[] }).ids.filter((x): x is string => typeof x === "string") : [];

/**
 * What the bulk bar says when the server refused a request, all or none: which ideas stopped it (by title, three at
 * most) and that nothing changed.
 */
export function refusalText(status: number, ids: readonly string[], titleOf: (id: string) => string | undefined): string {
  const titles = ids.map((id) => titleOf(id)).filter((t): t is string => !!t);
  const named = titles.length ? `${titles.slice(0, 3).map((t) => `“${t}”`).join(", ")}${titles.length > 3 ? ` and ${titles.length - 3} more` : ""}` : null;
  if (status === 404) return `Nothing was changed: ${named ?? "some of these ideas"} ${titles.length === 1 ? "is" : "are"} no longer there. The list is up to date now.`;
  if (status === 409) return named
    ? `Nothing was changed: ${named} can't take this now (planned, waiting in a workflow, or past ${titles.length === 1 ? "its" : "their"} window).`
    : "Nothing was changed: an idea changed meanwhile. The list is up to date now.";
  return "Couldn't update these ideas. Your role may not allow it.";
}
