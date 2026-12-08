import { describe, expect, it } from "vitest";
import { CHANGED_SINCE_SEEN, REFUSED_NOW, reviewEndText, reviewKey, reviewNext, reviewOutcome, reviewProgress, reviewQueue } from "@/components/agents/drawer/idea-actions";

const k = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; isComposing: boolean; defaultPrevented: boolean }> = {}) =>
  ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

describe("reviewKey", () => {
  it("maps the keys on review's container or the idea's title", () => {
    expect(reviewKey(k("ArrowRight"), "target")).toBe("next");
    expect(reviewKey(k("ArrowLeft"), "target")).toBe("prev");
    expect(reviewKey(k("s"), "target")).toBe("shortlist");
    expect(reviewKey(k("D"), "target")).toBe("dismiss");
    expect(reviewKey(k("z"), "target")).toBe("snooze");
    expect(reviewKey(k("Escape"), "target")).toBe("leave");
    expect(reviewKey(k("u"), "target")).toBeNull();
  });

  it("undoes on Ctrl+Z or Cmd+Z only, never Shift (redo) or Alt", () => {
    expect(reviewKey(k("z", { ctrlKey: true }), "target")).toBe("undo");
    expect(reviewKey(k("Z", { metaKey: true }), "target")).toBe("undo");
    expect(reviewKey(k("z", { ctrlKey: true, shiftKey: true }), "target")).toBeNull();
    expect(reviewKey(k("z", { ctrlKey: true, altKey: true }), "target")).toBeNull();
    expect(reviewKey(k("s", { ctrlKey: true }), "target")).toBeNull();
  });

  it("leaves a text field, a button and composing alone; Escape works from review's own buttons but not after a menu took it", () => {
    for (const key of ["ArrowRight", "s", "d", "z"]) expect(reviewKey(k(key), "inside")).toBeNull();
    expect(reviewKey(k("z", { ctrlKey: true }), "field")).toBeNull();
    expect(reviewKey(k("z", { ctrlKey: true }), "inside")).toBeNull();
    expect(reviewKey(k("Escape"), "field")).toBeNull();
    expect(reviewKey(k("Escape"), "inside")).toBe("leave");
    expect(reviewKey(k("Escape", { defaultPrevented: true }), "target")).toBeNull();
    expect(reviewKey(k("s", { isComposing: true }), "target")).toBeNull();
  });
});

describe("the queue", () => {
  it("appends only ideas it doesn't hold", () => {
    const q = reviewQueue([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }]);
    expect(q.map((o) => o.id)).toEqual(["a", "b", "c"]);
  });

  it("moves past decided ideas both ways; the end is the queue's length; an undone idea is found again", () => {
    const ids = ["a", "b", "c", "d"];
    expect(reviewNext(ids, 0, new Set(["b"]))).toBe(2);
    expect(reviewNext(ids, 2, new Set(["d"]))).toBe(4);
    expect(reviewNext(ids, 3, new Set(["b", "c"]), -1)).toBe(0);
    expect(reviewNext(ids, 0, new Set(), -1)).toBe(0);
    // Skip: the next one, decided or not around it.
    expect(reviewNext(ids, 1, new Set())).toBe(2);
    // Undo of c: no longer decided, so moving back from d finds it.
    expect(reviewNext(ids, 3, new Set(), -1)).toBe(2);
  });
});

describe("progress", () => {
  it("counts the place in the tab from where review started, against the total at entry", () => {
    expect(reviewProgress({ startOffset: 39, index: 0, totalAtEntry: 151, decided: 0, skipped: 0, arrived: 0 })).toEqual({ place: "40 of 151", tally: "0 decided · 0 skipped", arrived: null });
    expect(reviewProgress({ startOffset: 39, index: 11, totalAtEntry: 151, decided: 8, skipped: 3, arrived: 0 }).place).toBe("51 of 151");
  });

  it("notes ideas that arrived meanwhile", () => {
    expect(reviewProgress({ startOffset: 0, index: 5, totalAtEntry: 151, decided: 4, skipped: 1, arrived: 4 }).arrived).toBe("4 new ideas arrived since you started: they're in the list, not in this review");
    expect(reviewProgress({ startOffset: 0, index: 5, totalAtEntry: 151, decided: 4, skipped: 1, arrived: 1 }).arrived).toBe("1 new idea arrived since you started: it's in the list, not in this review");
  });

  it("counts ideas changed elsewhere apart from the skipped ones", () => {
    expect(reviewProgress({ startOffset: 0, index: 5, totalAtEntry: 151, decided: 3, skipped: 1, changed: 2, arrived: 0 }).tally).toBe("3 decided · 1 skipped · 2 changed elsewhere");
    expect(reviewEndText({ startOffset: 39, totalAtEntry: 151, decided: 3, skipped: 1, changed: 2 })).toBe("You've been through 6 of 151: 3 decided, 1 skipped, 2 changed elsewhere.");
  });

  it("counts arrivals from the server's total going up only, less the ideas a review Undo brought back", async () => {
    const { reviewArrivals } = await import("@/components/agents/drawer/idea-actions");
    // Decisions only lower the total (and a stale total before the poll moves nothing): no arrivals.
    expect(reviewArrivals({ arrived: 0, undone: 0 }, 151, 151)).toEqual({ arrived: 0, undone: 0 });
    expect(reviewArrivals({ arrived: 0, undone: 0 }, 151, 147)).toEqual({ arrived: 0, undone: 0 });
    // A Scout run adds 4.
    expect(reviewArrivals({ arrived: 0, undone: 0 }, 147, 151)).toEqual({ arrived: 4, undone: 0 });
    // An Undo brought one back: that rise is it, not an arrival.
    expect(reviewArrivals({ arrived: 0, undone: 1 }, 147, 148)).toEqual({ arrived: 0, undone: 0 });
    expect(reviewArrivals({ arrived: 2, undone: 1 }, 147, 150)).toEqual({ arrived: 4, undone: 0 });
  });

  it("says what was walked at the end", () => {
    expect(reviewEndText({ startOffset: 39, totalAtEntry: 151, decided: 90, skipped: 22 })).toBe("You've been through 112 of 151: 90 decided, 22 skipped.");
    expect(reviewEndText({ startOffset: 0, totalAtEntry: 151, decided: 140, skipped: 11 })).toBe("You've been through all 151: 140 decided, 11 skipped.");
  });
});

describe("reviewOutcome", () => {
  it("moves on after a decision or either 409, and stays on any other failure", () => {
    expect(reviewOutcome({ ok: true, changed: [] })).toEqual({ decided: true, move: true, message: null });
    expect(reviewOutcome({ ok: false, status: 409, detail: CHANGED_SINCE_SEEN })).toEqual({ decided: false, move: true, message: "Someone changed this idea meanwhile." });
    expect(reviewOutcome({ ok: false, status: 409, detail: "An idea changed meanwhile; nothing was changed" }).message).toBe("Someone changed this idea meanwhile.");
    expect(reviewOutcome({ ok: false, status: 409, detail: REFUSED_NOW })).toEqual({ decided: false, move: true, message: "This idea can't take that now: planned, waiting in a workflow, or past its window." });
    expect(reviewOutcome({ ok: false, status: 500, detail: "Server error" })).toEqual({ decided: false, move: false, message: "Server error" });
  });
});

describe("statusAfterUndo", () => {
  it("is the status Undo leaves the idea in, so review's next decision expects the right one", async () => {
    const { statusAfterUndo } = await import("@/components/agents/drawer/idea-actions");
    const now = new Date("2026-12-08T10:00:00Z");
    const none = new Map();
    // A re-check dismissed, then undone: back to review (no action returns an idea to "needs a re-check").
    expect(statusAfterUndo("dismiss", [{ id: "a", from: "NEEDS_REFRESH" }], none, "UTC", now, "a")).toBe("NEW");
    // A snooze whose day came, shortlisted, then undone: back to review.
    expect(statusAfterUndo("shortlist", [{ id: "a", from: "SNOOZED" }], new Map([["a", { snoozedUntil: "2026-12-01T09:00:00Z" }]]), "UTC", now, "a")).toBe("NEW");
    // A snooze still to come, dismissed, then undone: restored, then snoozed again.
    expect(statusAfterUndo("dismiss", [{ id: "a", from: "SNOOZED" }], new Map([["a", { snoozedUntil: "2026-12-20T09:00:00Z" }]]), "UTC", now, "a")).toBe("SNOOZED");
    expect(statusAfterUndo("shortlist", [{ id: "a", from: "NEW" }], none, "UTC", now, "a")).toBe("NEW");
    // Keep as is on a re-check: New either way, nothing to send.
    expect(statusAfterUndo("restore", [{ id: "a", from: "NEEDS_REFRESH" }], none, "UTC", now, "a")).toBe("NEW");
  });
});
