import { describe, expect, it } from "vitest";
import { chunkSteps, undoDoneIds, filterConfirmText, filterGroupText, filterShortText, NOTHING_TO_CHANGE, undoSteps, type UndoStep } from "@/components/agents/drawer/idea-actions";
import { filterBulkItems, filterCanSnooze } from "@/components/agents/drawer/ideas-filter-bulk";
import { ideasFilterParams, ideasPageUrl } from "@/lib/ideas-filter";

const now = new Date("2026-12-07T12:00:00Z");
const iso = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();

describe("chunkSteps", () => {
  it("splits each step into requests of at most max ideas, in order", () => {
    const ids = Array.from({ length: 250 }, (_, i) => `i${i}`);
    const steps: UndoStep[] = [{ ids, body: { action: "restore" }, expect: "DISMISSED" }, { ids: ["a"], body: { action: "shortlist" }, expect: "DISMISSED" }];
    const out = chunkSteps(steps, 100);
    expect(out.map((s) => s.ids.length)).toEqual([100, 100, 50, 1]);
    expect(out.flatMap((s) => s.ids)).toEqual([...ids, "a"]);
    expect(out[2]!.body).toEqual({ action: "restore" });
    expect(chunkSteps([], 100)).toEqual([]);
  });
});

describe("undoSteps with bulk-filter's answer", () => {
  it("reads the values to put back from changed when the row wasn't seen", () => {
    const changed = [
      { id: "s", from: "SNOOZED" as const, snoozedUntil: iso(5), dismissReason: null, validUntil: null },
      { id: "d", from: "DISMISSED" as const, snoozedUntil: null, dismissReason: "dull", validUntil: null },
    ];
    const { steps, skipped } = undoSteps("archive", changed, new Map(), "UTC", now);
    expect(skipped).toEqual([]);
    expect(steps).toEqual([
      { ids: ["s"], body: { action: "restore" }, expect: "ARCHIVED" },
      { ids: ["s"], body: { action: "snooze", until: "2026-12-12" }, expect: "NEW" },
      { ids: ["d"], body: { action: "dismiss", reason: "dull" }, expect: "ARCHIVED" },
    ]);
  });

  it("skips rows whose window has passed (they can't go back in play), but not a dismissal or archive", () => {
    const changed = [
      { id: "old", from: "SHORTLISTED" as const, validUntil: iso(-1) },
      { id: "oldDismissed", from: "DISMISSED" as const, validUntil: iso(-1) },
      { id: "live", from: "SHORTLISTED" as const, validUntil: iso(2) },
    ];
    const { steps, skipped } = undoSteps("archive", changed, new Map(), "UTC", now);
    expect(skipped).toEqual(["old"]);
    expect(steps.flatMap((s) => s.ids).sort()).toEqual(["live", "oldDismissed"]);
  });

  it("has no steps when every row is skipped, so no Undo is offered", () => {
    expect(undoSteps("dismiss", [{ id: "x", from: "NEW", validUntil: iso(-1) }], new Map(), "UTC", now).steps).toEqual([]);
  });
});

describe("filterGroupText", () => {
  it("names the tab and each filter set", () => {
    expect(filterGroupText({ status: "history", platforms: [], kind: "expired" })).toBe("History · Window passed");
    expect(filterGroupText({ status: "review", platforms: [], q: "linen", format: ["reel"], timing: "evergreen", signal: "product_fit", fresh: "new" })).toBe("To review · “linen” · Reel · Found this week · Evergreen · Strong product fit");
    expect(filterGroupText({ status: "shortlisted", platforms: [] })).toBe("Shortlisted");
    expect(filterGroupText({ status: "review", platforms: [], product: "p1" }, "Oak chair")).toBe("To review · Oak chair");
    expect(filterGroupText({ status: "review", platforms: [], product: "p1" })).toBe("To review · One product");
  });
});

describe("filterConfirmText", () => {
  it("asks with the action, count and group, and says whether it can be undone", () => {
    expect(filterConfirmText("dismiss", 12, "History · Window passed", true)).toEqual({ question: "Dismiss all 12 ideas in History · Window passed?", note: "Can't be undone: these ideas' windows have passed" });
    expect(filterConfirmText("shortlist", 1, "To review", false)).toEqual({ question: "Shortlist all 1 idea in To review?", note: "This can be undone for a few seconds" });
  });
  it("shows the new count when the group changed, and none left", () => {
    expect(filterConfirmText("dismiss", 13, "To review", false, 12).question).toBe("The group changed: now 13. Dismiss all 13 ideas in To review?");
    expect(filterConfirmText("dismiss", 0, "To review", false, 12)).toEqual({ question: "The group changed: nothing left to change", note: null });
    expect(filterConfirmText("archive", 0, "To review", false).question).toBe(NOTHING_TO_CHANGE);
  });
  it("says when someone else got there first", () => {
    expect(filterShortText(9, 12)).toBe("Someone else got there first: 9 of 12 changed");
    expect(filterShortText(12, 12)).toBeNull();
  });
});

describe("filterBulkItems", () => {
  it("follows the bulk bar's rules per tab; Window passed offers Archive first, then Dismiss", () => {
    expect(filterBulkItems("review", false).map((i) => i.body.action)).toEqual(["shortlist", "dismiss", "archive"]);
    expect(filterBulkItems("history", false).map((i) => i.body.action)).toEqual(["shortlist", "restore", "dismiss", "archive"]);
    expect(filterBulkItems("history", true).map((i) => i.body.action)).toEqual(["archive", "dismiss"]);
    expect([filterCanSnooze("review", false), filterCanSnooze("history", false), filterCanSnooze("history", true)]).toEqual([true, false, false]);
  });
});

describe("ideasFilterParams", () => {
  it("is the page URL's filter, without paging", () => {
    const f = { status: "review" as const, platforms: ["instagram", "unassigned"], sort: "recent" as const, q: "oak" };
    const params = Object.fromEntries(ideasFilterParams(f));
    expect(params).toEqual({ status: "review", platforms: "instagram", unassigned: "1", sort: "recent", q: "oak" });
    expect(ideasPageUrl("/b", f)).toContain(new URLSearchParams(ideasFilterParams(f)).toString());
  });
});

describe("undoDoneIds", () => {
  it("counts an idea once its last step was sent: a restore alone isn't back", () => {
    const steps: UndoStep[] = [
      { ids: ["a", "b"], body: { action: "restore" }, expect: "DISMISSED" },
      { ids: ["a", "b"], body: { action: "snooze", until: "2026-12-12" }, expect: "NEW" },
      { ids: ["c"], body: { action: "shortlist" }, expect: "DISMISSED" },
    ];
    expect(undoDoneIds(steps, new Set([0]))).toEqual([]);
    expect(undoDoneIds(steps, new Set([0, 1]))).toEqual(["a", "b"]);
    expect(undoDoneIds(steps, new Set([2]))).toEqual(["c"]);
  });
});
