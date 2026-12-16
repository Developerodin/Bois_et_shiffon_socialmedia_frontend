import { IDEA_ACTION_TARGET, IDEA_EXPIRABLE, IDEA_SNOOZE_MAX_DAYS, ideaActionAllowed, ideaPlannable, type IdeaActionKey, type IdeaFreshness, type IdeaRowView, type IdeaSnoozePreset, type IdeaStatus, type IdeaTab } from "@/shared";
import { platformLabel } from "@/lib/platform-filter";
import { addDays, zoneDay } from "@/lib/zoned-time";
import type { IdeasFilter, IdeasStatus } from "@/lib/ideas-filter";

/*
 * Pure helpers for Scout's idea actions (flag scout-ideas): what a card offers, what the server is sent, which cards
 * leave the list, Undo, the Plan gate and its post count, and the list's keys. Type-only and pure imports, so they load
 * in node tests. The rules themselves (targets, from-statuses, revives, snooze bounds) are the server's, shared
 * (shared/ideas.ts IDEA_ACTION_*, ideaActionAllowed); server/content/idea-lifecycle.ts applies them.
 */

/**
 * The lifecycle's action body, for PATCH opportunities/:id and POST opportunities/bulk (with `ids`). Snooze until: a
 * preset (09:00 brand time, worked out by the server) or a brand-local day YYYY-MM-DD.
 */
export type IdeaActionBody =
  | { action: "shortlist" }
  | { action: "restore" }
  | { action: "archive" }
  | { action: "dismiss"; reason?: string }
  | { action: "snooze"; until: IdeaSnoozePreset | string };

/** The row fields read here (shared IdeaRowView); the legacy list's rows may lack the lifecycle ones. */
type Row = Pick<IdeaRowView, "status"> & Partial<Pick<IdeaRowView, "inWorkflow" | "snoozedUntil" | "validUntil" | "dismissReason">>;

/**
 * How a card reads an idea, which is not always its status: a snooze whose day came is To review; an open idea past
 * its window is History and can only be dismissed or archived (the server refuses to revive it). `actions`: what the
 * person may do, in the card's order (Keep as is is `restore` on an idea asking for a re-check): what the server
 * allows now (ideaActionAllowed), less two UI rules: no Back to review on a due snooze (it reads as To review
 * already), and no Shortlist on a snooze still to come (Back to review or Snooze again first, as the card always had).
 */
export type IdeaView = { kind: "planned" | "held" | "review" | "refresh" | "snoozed" | "shortlisted" | "dismissed" | "archived" | "expired"; actions: IdeaActionKey[] };
const CARD_ORDER: readonly IdeaActionKey[] = ["restore", "shortlist", "snooze", "dismiss", "archive"];
export function ideaView(o: Row, now: number): IdeaView {
  if (o.status === "PLANNED") return { kind: "planned", actions: [] };
  if (o.inWorkflow) return { kind: "held", actions: [] };
  const passed = !!o.validUntil && Date.parse(o.validUntil) <= now;
  const snoozeAhead = o.status === "SNOOZED" && !!o.snoozedUntil && Date.parse(o.snoozedUntil) > now;
  const kind: IdeaView["kind"] =
    o.status === "EXPIRED" || (passed && (IDEA_EXPIRABLE as readonly IdeaStatus[]).includes(o.status)) ? "expired"
    : o.status === "NEEDS_REFRESH" ? "refresh"
    : o.status === "SNOOZED" ? (snoozeAhead ? "snoozed" : "review")
    : o.status === "SHORTLISTED" ? "shortlisted"
    : o.status === "DISMISSED" ? "dismissed"
    : o.status === "ARCHIVED" ? "archived"
    : "review";
  const at = new Date(now);
  const actions = CARD_ORDER.filter((a) =>
    ideaActionAllowed({ status: o.status, validUntil: o.validUntil ?? null }, a, at)
    && !(o.status === "SNOOZED" && (snoozeAhead ? a === "shortlist" : a === "restore")),
  );
  return { kind, actions };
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

/**
 * One of Undo's requests: put these ideas back with this action. `expect`: the status they have now, after the action
 * (or after this Undo's restore, for a snooze that needs one first); the server refuses an idea in another status (409
 * "Changed since you saw it", naming it), and an idea already back where this step puts it counts as done.
 */
export type UndoStep = { ids: string[]; body: IdeaActionBody; expect: IdeaStatus };
/** A moved idea as a bulk answer names it; bulk-filter's answer also carries the values Undo puts back. */
export type UndoChanged = { id: string; from: IdeaStatus; snoozedUntil?: string | null; dismissReason?: string | null; validUntil?: string | null };

/**
 * Undo of an action that moved `changed` (the bulk answer: each id and its status before), as bulk requests in order.
 * The values to put back come from `before` (the rows seen), else from `changed` itself (bulk-filter's answer).
 * Each idea goes back to its own previous status, not to New (plan review M-3):
 * - SNOOZED: snoozed again to its day (the row's snoozedUntil, in the brand zone) while that day is still after
 *   today; else back to review (the snooze would have ended). From Dismissed or Archived a snooze needs a restore first.
 * - DISMISSED: dismissed again with the reason it had, when the row carried it.
 * - NEEDS_REFRESH: back to review (no action returns an idea to "needs a re-check"; it is in To review either way).
 * - EXPIRED and PLANNED: nothing can put them back (`skipped`).
 * An idea already where Undo would put it (Keep as is on a re-check: New either way) needs nothing.
 * Not atomic across steps: runUndo carries on past ideas the server names, and a step that fails otherwise leaves the
 * earlier ones done; the caller says so and reads again.
 */
export function undoSteps(did: IdeaActionKey, changed: readonly UndoChanged[], before: ReadonlyMap<string, Pick<Row, "snoozedUntil" | "dismissReason">>, zone: string, now: Date): { steps: UndoStep[]; skipped: string[] } {
  const after = IDEA_ACTION_TARGET[did];
  const today = zoneDay(now, zone);
  const groups = new Map<string, UndoStep>();
  const restoreFirst: string[] = [];
  const skipped: string[] = [];
  const add = (body: IdeaActionBody, id: string, expect: IdeaStatus = after) => {
    const key = JSON.stringify([body, expect]);
    const g = groups.get(key) ?? { ids: [], body, expect };
    g.ids.push(id);
    groups.set(key, g);
  };
  for (const c of changed) {
    const { id, from } = c;
    // A row the answer carries its window for (bulk-filter): one whose window has passed can't be put back in play.
    const pastWindow = !!c.validUntil && Date.parse(c.validUntil) <= now.getTime() && from !== "DISMISSED" && from !== "ARCHIVED";
    if (from === "EXPIRED" || from === "PLANNED" || pastWindow) {
      skipped.push(id);
      continue;
    }
    const was = before.get(id) ?? c;
    if (from === "SNOOZED") {
      const until = was.snoozedUntil;
      const day = until ? zoneDay(new Date(until), zone) : null;
      if (day && day > today) {
        const first = after === "DISMISSED" || after === "ARCHIVED";
        if (first) restoreFirst.push(id);
        add({ action: "snooze", until: day }, id, first ? IDEA_ACTION_TARGET.restore : after);
        continue;
      }
      if (after !== "NEW") add({ action: "restore" }, id);
      continue;
    }
    if (from === "DISMISSED") {
      const reason = was.dismissReason;
      add(reason ? { action: "dismiss", reason } : { action: "dismiss" }, id);
      continue;
    }
    const back: IdeaActionKey = from === "SHORTLISTED" ? "shortlist" : from === "ARCHIVED" ? "archive" : "restore";
    if (IDEA_ACTION_TARGET[back] !== after) add({ action: back } as IdeaActionBody, id);
  }
  const steps = [...(restoreFirst.length ? [{ ids: restoreFirst, body: { action: "restore" } as IdeaActionBody, expect: after }] : []), ...groups.values()];
  return { steps, skipped };
}

/** The server's detail on a 409 for an idea not in the `expect`ed status (idea-lifecycle.ts applyIdeaAction). */
export const CHANGED_SINCE_SEEN = "Changed since you saw it";
/** The ideas a refused Undo step names: changed since the person saw them, or (else) unable to go back now. */
export type UndoRefusal = { ids: string[]; changed: boolean };
/** Reads an error's status and problem body as an UndoRefusal: a 409 that names ideas, else null. */
export function undoRefusal(status: number, data: unknown): UndoRefusal | null {
  const ids = status === 409 ? problemIds(data) : [];
  if (!ids.length) return null;
  return { ids, changed: (data as { detail?: unknown }).detail === CHANGED_SINCE_SEEN };
}

/**
 * Sends Undo's steps in order (`send`: one bulk request, all or none). When the server refuses some ideas by name
 * (`refused` reads them from the error), the step goes again without them and they sit out the later steps too:
 * nothing changed for them. Returns them, changed since seen apart from the rest. Any other error is thrown, with the
 * earlier steps done.
 */
export async function runUndo(steps: readonly UndoStep[], send: (step: UndoStep) => Promise<unknown>, refused: (e: unknown) => UndoRefusal | null): Promise<{ changed: string[]; blocked: string[] }> {
  const out = { changed: [] as string[], blocked: [] as string[] };
  const left = (id: string) => !out.changed.includes(id) && !out.blocked.includes(id);
  for (const step of steps) {
    let ids = step.ids.filter(left);
    while (ids.length) {
      try {
        await send({ ...step, ids });
        break;
      } catch (e) {
        const r = refused(e);
        const named = r ? r.ids.filter((id) => ids.includes(id)) : [];
        if (!r || !named.length) throw e;
        (r.changed ? out.changed : out.blocked).push(...named);
        ids = ids.filter((id) => !named.includes(id));
      }
    }
  }
  return out;
}

/**
 * The ideas Undo put back in To review (its restore went through) but couldn't snooze again after (that step was
 * refused for them or failed): `sent`, the steps (with the ids they were sent for) the server accepted.
 */
export function restoredNotSnoozed(steps: readonly UndoStep[], sent: readonly UndoStep[]): string[] {
  const ids = (from: readonly UndoStep[], action: IdeaActionKey) => new Set(from.filter((s) => s.body.action === action).flatMap((s) => s.ids));
  const restored = ids(sent, "restore");
  const snoozed = ids(sent, "snooze");
  return [...ids(steps, "snooze")].filter((id) => restored.has(id) && !snoozed.has(id));
}

/** Undo's warning for restoredNotSnoozed: those ideas are in To review now, not snoozed to their day. */
export function backInReviewText(ids: readonly string[], titleOf: (id: string) => string | undefined): string {
  const them = ids.length === 1 ? "it" : "them";
  return `${namedIdeas(ids, titleOf) ?? (ids.length === 1 ? "One idea" : `${ids.length} ideas`)} ${ids.length === 1 ? "is" : "are"} back in To review: snoozing ${them} again didn't go through. Snooze ${them} from there if you still want to.`;
}

/** “Oak care”, “Linen”, “Rugs” and 2 more (three titles at most), or null when none is known. */
function namedIdeas(ids: readonly string[], titleOf: (id: string) => string | undefined): string | null {
  const titles = ids.map((id) => titleOf(id)).filter((t): t is string => !!t);
  if (!titles.length) return null;
  return `${titles.slice(0, 3).map((t) => `“${t}”`).join(", ")}${titles.length > 3 ? ` and ${titles.length - 3} more` : ""}`;
}

/** What Undo's warning says about the ideas runUndo left where they were: which ones, why, and that nothing changed for them. */
export function undoMissText(miss: { changed: readonly string[]; blocked: readonly string[] }, titleOf: (id: string) => string | undefined): string {
  const say = (ids: readonly string[], why: (them: string) => string) => {
    const them = ids.length === 1 ? "it" : "them";
    return `${namedIdeas(ids, titleOf) ?? (ids.length === 1 ? "One idea" : `${ids.length} ideas`)} ${why(them)}, so nothing was changed for ${them}.`;
  };
  return [
    miss.changed.length ? say(miss.changed, (them) => `changed since you saw ${them}`) : null,
    miss.blocked.length ? say(miss.blocked, () => `can't go back now (planned, waiting in a workflow, or past ${miss.blocked.length === 1 ? "its" : "their"} window)`) : null,
  ].filter(Boolean).join(" ");
}

/** A snooze's day bounds for the date field: tomorrow to IDEA_SNOOZE_MAX_DAYS ahead in the brand's zone. */
export function snoozeBounds(zone: string, now: Date): { min: string; max: string } {
  const today = zoneDay(now, zone);
  return { min: addDays(today, 1), max: addDays(today, IDEA_SNOOZE_MAX_DAYS) };
}

/**
 * Whether Plan can take this idea now (shared ideaPlannable: new or shortlisted, no workflow holds it, its window
 * open). The legacy list's rows may lack validUntil.
 */
export const plannableNow = (o: Row, now: number): boolean => ideaPlannable({ status: o.status, validUntil: o.validUntil ?? null, inWorkflow: o.inWorkflow }, new Date(now));

/**
 * Whether a card can be picked, the one rule for its checkbox and Select visible: by a decider when an action can take
 * the idea now (ideaView), by a planner when Plan can (plannableNow). Plan then counts the picked ideas plannableNow.
 */
export const ideaPickable = (o: Row, can: { decide: boolean; plan: boolean }, now: number): boolean =>
  (can.decide && ideaView(o, now).actions.length > 0) || (can.plan && plannableNow(o, now));

/**
 * Adds ideas to a selection up to `max` (the bulk route's IDEA_BULK_MAX: one request changes at most that many), in
 * order; `left`: how many didn't fit.
 */
export function pickUpTo<T extends { id: string }>(picked: ReadonlyMap<string, T>, add: readonly T[], max: number): { picked: Map<string, T>; left: number } {
  const next = new Map(picked);
  let left = 0;
  for (const o of add) {
    if (next.has(o.id)) continue;
    if (next.size >= max) left++;
    else next.set(o.id, o);
  }
  return { picked: next, left };
}

/** What the list says when a selection is full. */
export const pickCapText = (max: number, left: number): string =>
  `You can select up to ${max} ideas at a time${left > 0 ? `: ${left} more ${left === 1 ? "wasn't" : "weren't"} selected` : ""}. Act on these first, then select more.`;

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
export function postPreview(ideas: readonly { channels: readonly string[] }[], maxPosts: number): string | null {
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

/** After Shortlist: where the ideas went (the toast offers to open the Planner). */
export const shortlistedText = (n: number): string => (n === 1 ? "Shortlisted. It is waiting in the Planner." : `Shortlisted ${n} ideas. They are waiting in the Planner.`);

/** The ids a refused request names (the problem body's `ids`, a 404 or 409 from the lifecycle routes). */
export const problemIds = (data: unknown): string[] =>
  data && typeof data === "object" && Array.isArray((data as { ids?: unknown }).ids) ? (data as { ids: unknown[] }).ids.filter((x): x is string => typeof x === "string") : [];

/**
 * What the bulk bar says when the server refused a request, all or none: which ideas stopped it (by title, three at
 * most) and that nothing changed.
 */
export function refusalText(status: number, ids: readonly string[], titleOf: (id: string) => string | undefined): string {
  const titles = ids.filter((id) => !!titleOf(id));
  const named = namedIdeas(ids, titleOf);
  if (status === 404) return `Nothing was changed: ${named ?? "some of these ideas"} ${titles.length === 1 ? "is" : "are"} no longer there. The list is up to date now.`;
  if (status === 409) return named
    ? `Nothing was changed: ${named} can't take this now (planned, waiting in a workflow, or past ${titles.length === 1 ? "its" : "their"} window).`
    : "Nothing was changed: an idea changed meanwhile. The list is up to date now.";
  return "Couldn't update these ideas. Your role may not allow it.";
}

/*
 * Review mode (plan 2026-12-07-scout-ideas-ux.md, Phase 4): one idea at a time, from the focused card.
 */

/** The server's detail on a 409 for an idea that can't take the action now (idea-lifecycle.ts applyIdeaAction). */
export const REFUSED_NOW = "Planned, waiting in a workflow, or past its window";

/** A review key's meaning. */
export type ReviewKey = "next" | "prev" | "shortlist" | "dismiss" | "snooze" | "undo" | "leave";
const REVIEW_KEYS: Record<string, ReviewKey> = { ArrowRight: "next", ArrowLeft: "prev", s: "shortlist", S: "shortlist", d: "dismiss", D: "dismiss", z: "snooze", Z: "snooze" };
/**
 * Review's keys, on its container. `where`: "target" when focus is on the container or the idea's title, "inside" on
 * another of review's own elements (a button), "field" in a text field, a menu, a dialog or outside review.
 * - The move and decision keys only on the target, never with Ctrl, Alt or Meta, never while composing (IME).
 * - Ctrl+Z or Cmd+Z (not with Shift, the browser's redo, or Alt): undo, on the target only, so a field's own undo
 *   works; the caller prevents the event only when there is a decision to undo.
 * - Escape: leave review from anywhere in review's own elements (a button too: else the drawer would close), unless a
 *   menu or dialog already took it (defaultPrevented) or focus is in a field.
 */
export function reviewKey(e: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean; isComposing?: boolean; defaultPrevented?: boolean }, where: "target" | "inside" | "field"): ReviewKey | null {
  if (e.isComposing || where === "field") return null;
  if (e.key === "Escape") return e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey ? null : "leave";
  if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) return where === "target" ? "undo" : null;
  if (e.ctrlKey || e.altKey || e.metaKey || where !== "target") return null;
  return REVIEW_KEYS[e.key] ?? null;
}

/** Review's queue with a fetched page appended: only the ideas it doesn't hold yet. */
export function reviewQueue<T extends { id: string }>(rows: readonly T[], add: readonly T[]): T[] {
  const held = new Set(rows.map((o) => o.id));
  return [...rows, ...add.filter((o) => !held.has(o.id) && (held.add(o.id), true))];
}

/**
 * The index to move to from `index`, past decided ideas: forward, the next undecided one, or `ids.length` (the end);
 * back, the previous undecided one, or `index` when there is none.
 */
export function reviewNext(ids: readonly string[], index: number, decided: ReadonlySet<string>, step: 1 | -1 = 1): number {
  for (let i = index + step; i >= 0 && i < ids.length; i += step) if (!decided.has(ids[i]!)) return i;
  return step === 1 ? ids.length : index;
}

/**
 * Review's progress: the place in the tab ("40 of 151": where review started, plus the queue index, against the total
 * at entry, fixed), the tally, and the ideas that arrived meanwhile (reviewArrivals). New ideas are not added to the queue.
 */
export function reviewProgress(p: { startOffset: number; index: number; totalAtEntry: number; decided: number; skipped: number; changed?: number; arrived: number }): { place: string; tally: string; arrived: string | null } {
  const at = p.startOffset + p.index + 1;
  const n = p.arrived;
  return {
    place: `${at} of ${Math.max(p.totalAtEntry, at)}`,
    tally: `${p.decided} decided · ${p.skipped} skipped${p.changed ? ` · ${p.changed} changed elsewhere` : ""}`,
    // Where they sit depends on the sort (top under Recently found): only that they're in the list, not this review.
    arrived: n > 0 ? `${n} new ${n === 1 ? "idea" : "ideas"} arrived since you started: ${n === 1 ? "it's" : "they're"} in the list, not in this review` : null,
  };
}

/**
 * Ideas that arrived during review, from the server's tab total as the list's poll reads it (`before` → `now`):
 * decisions only ever lower it (and a total not yet polled after them moves nothing), so only a rise counts, less the
 * ideas a review Undo brought back (`undone`, used up by the rise they cause). Not from the list's hidden rows: those
 * cover only the pages the list loaded, not the ones review fetched itself. Someone else restoring an idea counts too.
 * It only ever undercounts: decisions (review's or anyone's) inside one poll's window net off against arrivals in it
 * (5 decisions and a Scout run of 8 read as 3), and an Undo before the poll saw its decision leaves one rise unused.
 */
export function reviewArrivals(seen: { arrived: number; undone: number }, before: number, now: number): { arrived: number; undone: number } {
  const rise = Math.max(0, now - before);
  const back = Math.min(rise, seen.undone);
  return { arrived: seen.arrived + rise - back, undone: seen.undone - back };
}

/** The end screen's count: "all 151" only for a walk from the top of the tab. */
export function reviewEndText(p: { startOffset: number; totalAtEntry: number; decided: number; skipped: number; changed?: number }): string {
  const changed = p.changed ?? 0;
  const walked = p.decided + p.skipped + changed;
  return `You've been through ${p.startOffset === 0 ? `all ${Math.max(walked, p.totalAtEntry)}` : `${walked} of ${p.totalAtEntry}`}: ${p.decided} decided, ${p.skipped} skipped${changed ? `, ${changed} changed elsewhere` : ""}.`;
}

/** What the drawer list's act answers: what the server moved, or why not. */
export type ActResult = { ok: true; changed: { id: string; from: IdeaStatus }[] } | { ok: false; status: number; detail: string };

/**
 * What review does with a decision's answer: a success counts and moves on; a 409 moves on without counting (the
 * refusal says why; any other 409 means someone changed the idea); any other failure keeps the idea, its error shown.
 */
export function reviewOutcome(r: ActResult): { decided: boolean; move: boolean; message: string | null } {
  if (r.ok) return { decided: true, move: true, message: null };
  if (r.status === 409) return { decided: false, move: true, message: r.detail === REFUSED_NOW ? "This idea can't take that now: planned, waiting in a workflow, or past its window." : "Someone changed this idea meanwhile." };
  return { decided: false, move: false, message: r.detail };
}

/**
 * The status an Undo of `did` leaves idea `id` in (its last step's target; none: where the action put it). Not always
 * the status before: a re-check or a snooze whose day came goes back to New. Review mode keeps its row in step with it,
 * so the next decision's `expect` is right.
 */
export function statusAfterUndo(did: IdeaActionKey, changed: readonly { id: string; from: IdeaStatus }[], before: ReadonlyMap<string, Pick<Row, "snoozedUntil" | "dismissReason">>, zone: string, now: Date, id: string): IdeaStatus {
  const mine = undoSteps(did, changed, before, zone, now).steps.filter((s) => s.ids.includes(id));
  return IDEA_ACTION_TARGET[mine.length ? mine[mine.length - 1]!.body.action : did];
}

/** Undo's steps as requests of at most `max` ideas (the bulk route's cap), in the same order. */
export function chunkSteps(steps: readonly UndoStep[], max: number): UndoStep[] {
  return steps.flatMap((s) => Array.from({ length: Math.ceil(s.ids.length / max) }, (_, i) => ({ ...s, ids: s.ids.slice(i * max, (i + 1) * max) })));
}

export const TAB_LABEL: Record<IdeaTab, string> = { review: "To review", shortlisted: "Shortlisted", snoozed: "Snoozed", planned: "Planned", history: "History" };
export const FRESH_LABEL: Record<IdeaFreshness, string> = { new: "Found this week", recent: "8 to 30 days old", stale: "Older than 30 days" };
const word = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

/**
 * The group "All n matching" acts on, in words: the tab, then each filter set ("History · Window passed"). `product`:
 * the product filter's title; without it (a filter kept from before, its ideas not loaded yet) "One product".
 */
export function filterGroupText(f: IdeasFilter, product?: string): string {
  const parts = [TAB_LABEL[f.status as IdeaTab] ?? word(f.status)];
  if (f.q) parts.push(`“${f.q}”`);
  if (f.platforms.length) parts.push(f.platforms.map(platformLabel).join(", "));
  if (f.product) parts.push(product ?? "One product");
  if (f.format?.length) parts.push(f.format.map(word).join(", "));
  if (f.fresh) parts.push(FRESH_LABEL[f.fresh]);
  if (f.timing === "evergreen") parts.push("Evergreen");
  if (f.signal === "product_fit") parts.push("Strong product fit");
  if (f.kind === "expired") parts.push("Window passed");
  return parts.join(" · ");
}

const FILTER_VERB: Record<IdeaActionKey, string> = { shortlist: "Shortlist", restore: "Move back to review", snooze: "Snooze", dismiss: "Dismiss", archive: "Archive" };
export const NOTHING_TO_CHANGE = "No ideas here can take this";

/**
 * The confirm of "All n matching": the question (or that none can take it), and whether it can be undone (not on
 * Window passed: those can't go back in play). `was`: the count the person last confirmed, when the group changed.
 */
export function filterConfirmText(action: IdeaActionKey, count: number, group: string, final: boolean, was?: number): { question: string; note: string | null } {
  const ask = count === 0 ? NOTHING_TO_CHANGE : `${FILTER_VERB[action]} all ${count} ${count === 1 ? "idea" : "ideas"} in ${group}?`;
  const question = was === undefined ? ask : count === 0 ? "The group changed: nothing left to change" : `The group changed: now ${count}. ${ask}`;
  return { question, note: count === 0 ? null : final ? "Can't be undone: these ideas' windows have passed" : "This can be undone for a few seconds" };
}

/** After an apply: fewer changed than confirmed means someone else moved some first. */
export const filterShortText = (changed: number, expected: number): string | null =>
  changed < expected ? `Someone else got there first: ${changed} of ${expected} changed` : null;

/** The ideas Undo has put all the way back: those whose last step (by index in `steps`) was sent. */
export function undoDoneIds(steps: readonly UndoStep[], sent: ReadonlySet<number>): string[] {
  const last = new Map<string, number>();
  steps.forEach((s, i) => s.ids.forEach((id) => last.set(id, i)));
  return [...last].filter(([, i]) => sent.has(i)).map(([id]) => id);
}
