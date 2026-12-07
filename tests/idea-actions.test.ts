import { describe, expect, it } from "vitest";
import { backInReviewText, CHANGED_SINCE_SEEN, doneText, ideaPickable, ideaView, keyDecision, leavesList, listKey, pickCapText, pickUpTo, planGate, plannableNow, postPreview, restoredNotSnoozed, runUndo, snoozeBounds, undoMissText, undoRefusal, undoSteps, type UndoStep } from "@/components/agents/drawer/idea-actions";

const now = Date.parse("2026-12-07T12:00:00Z");
const iso = (days: number) => new Date(now + days * 86_400_000).toISOString();

describe("ideaView", () => {
  it("reads a due snooze as To review and a future one as snoozed", () => {
    expect(ideaView({ status: "SNOOZED", snoozedUntil: iso(-1) }, now)).toEqual({ kind: "review", actions: ["shortlist", "snooze", "dismiss", "archive"] });
    expect(ideaView({ status: "SNOOZED", snoozedUntil: iso(2) }, now)).toEqual({ kind: "snoozed", actions: ["restore", "snooze", "dismiss", "archive"] });
  });

  it("offers what the shared rules allow on every other status", () => {
    expect(ideaView({ status: "NEW" }, now)).toEqual({ kind: "review", actions: ["shortlist", "snooze", "dismiss", "archive"] });
    expect(ideaView({ status: "SHORTLISTED", validUntil: iso(3) }, now)).toEqual({ kind: "shortlisted", actions: ["restore", "snooze", "dismiss", "archive"] });
    expect(ideaView({ status: "DISMISSED" }, now)).toEqual({ kind: "dismissed", actions: ["restore", "shortlist", "archive"] });
    expect(ideaView({ status: "NEEDS_REFRESH" }, now)).toEqual({ kind: "refresh", actions: ["restore", "shortlist", "snooze", "dismiss", "archive"] });
  });

  it("offers only Dismiss and Archive once the window passed, or on an expired idea", () => {
    expect(ideaView({ status: "SHORTLISTED", validUntil: iso(-1) }, now)).toEqual({ kind: "expired", actions: ["dismiss", "archive"] });
    expect(ideaView({ status: "EXPIRED" }, now).actions).toEqual(["dismiss", "archive"]);
    // A dismissed or archived idea past its window keeps its reading, but can't be revived (shared ideaActionAllowed).
    expect(ideaView({ status: "DISMISSED", validUntil: iso(-1) }, now)).toEqual({ kind: "dismissed", actions: ["archive"] });
    expect(ideaView({ status: "ARCHIVED", validUntil: iso(-1) }, now)).toEqual({ kind: "archived", actions: ["dismiss"] });
  });

  it("asks for a re-check with Keep as is (restore) first; planned and held ideas take no action", () => {
    expect(ideaView({ status: "NEEDS_REFRESH" }, now).actions[0]).toBe("restore");
    expect(ideaView({ status: "PLANNED" }, now).actions).toEqual([]);
    expect(ideaView({ status: "NEW", inWorkflow: true }, now)).toEqual({ kind: "held", actions: [] });
    expect(ideaView({ status: "ARCHIVED" }, now).actions).toEqual(["restore", "shortlist", "dismiss"]);
  });
});

describe("leavesList", () => {
  it("hides a card only when its action takes it out of the list shown", () => {
    expect(leavesList("review", "shortlist")).toBe(true);
    expect(leavesList("review", "restore")).toBe(false); // Keep as is stays in To review
    expect(leavesList("snoozed", "snooze")).toBe(false);
    expect(leavesList("history", "archive")).toBe(false);
    expect(leavesList("open", "shortlist")).toBe(false);
    expect(leavesList("open", "dismiss")).toBe(true);
    expect(leavesList("all", "dismiss")).toBe(false);
    expect(leavesList("all", "snooze")).toBe(true);
  });
});

describe("undoSteps", () => {
  const zone = "Europe/Paris";
  it("puts each idea back to its own status, not New", () => {
    const { steps, skipped } = undoSteps("dismiss", [{ id: "a", from: "NEW" }, { id: "b", from: "SHORTLISTED" }, { id: "c", from: "ARCHIVED" }, { id: "d", from: "NEW" }], new Map(), zone, new Date(now));
    expect(skipped).toEqual([]);
    expect(steps).toEqual([
      { ids: ["a", "d"], body: { action: "restore" }, expect: "DISMISSED" },
      { ids: ["b"], body: { action: "shortlist" }, expect: "DISMISSED" },
      { ids: ["c"], body: { action: "archive" }, expect: "DISMISSED" },
    ]);
  });

  it("snoozes again to the brand-local day while it is ahead, restoring first from Dismissed; else back to review", () => {
    const before = new Map([["a", { snoozedUntil: "2026-12-10T08:00:00Z" }], ["b", { snoozedUntil: "2026-12-07T08:00:00Z" }]]);
    const { steps } = undoSteps("dismiss", [{ id: "a", from: "SNOOZED" }, { id: "b", from: "SNOOZED" }], before, zone, new Date(now));
    expect(steps).toEqual([
      { ids: ["a"], body: { action: "restore" }, expect: "DISMISSED" },
      // After this Undo's own restore, the snooze expects New.
      { ids: ["a"], body: { action: "snooze", until: "2026-12-10" }, expect: "NEW" },
      { ids: ["b"], body: { action: "restore" }, expect: "DISMISSED" },
    ]);
  });

  it("re-dismisses with the reason it had, skips what can't go back, and needs nothing after Keep as is", () => {
    expect(undoSteps("shortlist", [{ id: "a", from: "DISMISSED" }], new Map([["a", { dismissReason: "Off brand" }]]), zone, new Date(now)).steps).toEqual([{ ids: ["a"], body: { action: "dismiss", reason: "Off brand" }, expect: "SHORTLISTED" }]);
    expect(undoSteps("archive", [{ id: "e", from: "EXPIRED" }], new Map(), zone, new Date(now))).toEqual({ steps: [], skipped: ["e"] });
    expect(undoSteps("restore", [{ id: "r", from: "NEEDS_REFRESH" }], new Map(), zone, new Date(now)).steps).toEqual([]);
    expect(undoSteps("shortlist", [{ id: "r", from: "NEEDS_REFRESH" }], new Map(), zone, new Date(now)).steps).toEqual([{ ids: ["r"], body: { action: "restore" }, expect: "SHORTLISTED" }]);
  });
});

describe("runUndo", () => {
  const step = (ids: string[], action: "restore" | "shortlist" = "restore"): UndoStep => ({ ids, body: { action }, expect: "DISMISSED" });
  const conflict = (ids: string[], detail = CHANGED_SINCE_SEEN) => Object.assign(new Error("409"), { status: 409, data: { detail, ids } });
  const refused = (e: unknown) => undoRefusal((e as { status: number }).status, (e as { data: unknown }).data);

  it("sends each step, and again without the ideas a 409 names, which sit out the later steps", async () => {
    const sent: string[][] = [];
    const send = async (s: UndoStep) => {
      sent.push(s.ids);
      if (s.ids.includes("b")) throw conflict(["b"]);
      if (s.ids.includes("c")) throw conflict(["c"], "Planned, waiting in a workflow, or past its window");
    };
    const miss = await runUndo([step(["a", "b", "c"]), step(["b", "d"], "shortlist")], send, refused);
    expect(miss).toEqual({ changed: ["b"], blocked: ["c"] });
    expect(sent).toEqual([["a", "b", "c"], ["a", "c"], ["a"], ["d"]]);
  });

  it("throws any other error, and a 409 naming none of the step's ideas", async () => {
    await expect(runUndo([step(["a"])], async () => { throw new Error("offline"); }, refused)).rejects.toThrow("offline");
    await expect(runUndo([step(["a"])], async () => { throw conflict(["z"]); }, refused)).rejects.toThrow("409");
    await expect(runUndo([step(["a"])], async () => { throw Object.assign(new Error("409"), { status: 409, data: { detail: "An idea changed meanwhile; nothing was changed" } }); }, refused)).rejects.toThrow("409");
  });

  it("reads only a 409 that names ideas, and tells the server's changed-since-seen detail apart", () => {
    expect(undoRefusal(409, { detail: "Changed since you saw it", ids: ["a"] })).toEqual({ ids: ["a"], changed: true });
    expect(undoRefusal(409, { detail: "Planned, waiting in a workflow, or past its window", ids: ["a"] })).toEqual({ ids: ["a"], changed: false });
    expect(undoRefusal(409, { detail: "x" })).toBeNull();
    expect(undoRefusal(404, { ids: ["a"] })).toBeNull();
  });

  it("names the ideas left as they were and says nothing changed for them", () => {
    const titles: Record<string, string> = { a: "Oak care", b: "Linen" };
    expect(undoMissText({ changed: ["a"], blocked: [] }, (id) => titles[id])).toBe("“Oak care” changed since you saw it, so nothing was changed for it.");
    expect(undoMissText({ changed: ["a", "b"], blocked: ["x"] }, (id) => titles[id])).toBe(
      "“Oak care”, “Linen” changed since you saw them, so nothing was changed for them. One idea can't go back now (planned, waiting in a workflow, or past its window), so nothing was changed for it.",
    );
  });
});

describe("a restore then snooze Undo left half done", () => {
  const steps: UndoStep[] = [
    { ids: ["a", "b"], body: { action: "restore" }, expect: "DISMISSED" },
    { ids: ["a", "b"], body: { action: "snooze", until: "2026-12-20" }, expect: "NEW" },
    { ids: ["c"], body: { action: "shortlist" }, expect: "DISMISSED" },
  ];
  it("names the ideas restored but not snoozed again, and none when both went through or neither did", () => {
    expect(restoredNotSnoozed(steps, [steps[0]!])).toEqual(["a", "b"]);
    expect(restoredNotSnoozed(steps, [steps[0]!, { ...steps[1]!, ids: ["a"] }])).toEqual(["b"]);
    expect(restoredNotSnoozed(steps, steps)).toEqual([]);
    expect(restoredNotSnoozed(steps, [])).toEqual([]);
  });
  it("says they are back in To review", () => {
    expect(backInReviewText(["a"], () => "Oak care")).toBe("“Oak care” is back in To review: snoozing it again didn't go through. Snooze it from there if you still want to.");
    expect(backInReviewText(["a", "b"], () => undefined)).toMatch(/^2 ideas are back in To review/);
  });
});

describe("picking ideas", () => {
  const can = { decide: true, plan: true };
  it("plans only new or shortlisted ideas no workflow holds, in their window (shared ideaPlannable)", () => {
    expect(plannableNow({ status: "NEW" }, now)).toBe(true);
    expect(plannableNow({ status: "SHORTLISTED", validUntil: iso(-1) }, now)).toBe(false);
    expect(plannableNow({ status: "SHORTLISTED", inWorkflow: true }, now)).toBe(false);
    expect(plannableNow({ status: "SNOOZED" }, now)).toBe(false);
  });
  it("lets a decider pick what an action can take, a planner only what Plan can", () => {
    expect(ideaPickable({ status: "DISMISSED" }, can, now)).toBe(true);
    expect(ideaPickable({ status: "DISMISSED" }, { decide: false, plan: true }, now)).toBe(false);
    expect(ideaPickable({ status: "NEW", validUntil: iso(-1) }, { decide: false, plan: true }, now)).toBe(false);
    expect(ideaPickable({ status: "PLANNED" }, can, now)).toBe(false);
    expect(ideaPickable({ status: "NEW", inWorkflow: true }, can, now)).toBe(false);
  });
  it("caps a selection, keeping the first ones, and says how many didn't fit", () => {
    const row = (id: string) => ({ id });
    const start = new Map([["a", row("a")]]);
    const r = pickUpTo(start, ["a", "b", "c", "d"].map(row), 3);
    expect([...r.picked.keys()]).toEqual(["a", "b", "c"]);
    expect(r.left).toBe(1);
    expect(start.size).toBe(1);
    expect(pickCapText(100, 1)).toBe("You can select up to 100 ideas at a time: 1 more wasn't selected. Act on these first, then select more.");
    expect(pickCapText(100, 0)).toBe("You can select up to 100 ideas at a time. Act on these first, then select more.");
  });
});

describe("snoozeBounds", () => {
  it("runs from the brand's tomorrow to 180 days ahead", () => {
    // 23:30 UTC on 7 Dec is already 8 Dec in Paris.
    expect(snoozeBounds("Europe/Paris", new Date("2026-12-07T23:30:00Z"))).toEqual({ min: "2026-12-09", max: "2027-06-06" });
    expect(snoozeBounds("UTC", new Date("2026-12-07T23:30:00Z")).min).toBe("2026-12-08");
  });
});

describe("planGate", () => {
  it("plans the selection, else the free shortlisted ideas, and stops above five with the reason", () => {
    expect(planGate(3, 9, 5)).toEqual({ label: "Plan selected (3)", disabled: false, why: null });
    expect(planGate(7, 0, 5)).toEqual({ label: "Plan selected (7)", disabled: true, why: "A plan takes up to 5 ideas: unselect 2." });
    expect(planGate(0, 2, 5)).toEqual({ label: "Plan shortlisted (2)", disabled: false, why: null });
    expect(planGate(0, 6, 5).why).toBe("A plan takes up to 5 ideas: select the ones to plan.");
    expect(planGate(0, 0, 5)).toEqual({ label: "Plan shortlisted (0)", disabled: true, why: null });
  });
});

describe("postPreview", () => {
  it("multiplies the ideas by their channels, capped at a workflow's posts", () => {
    expect(postPreview([{ channels: ["INSTAGRAM_POST", "PINTEREST_PIN"] }, { channels: ["INSTAGRAM_POST"] }, { channels: [] }], 40)).toBe("3 ideas × 2 channels = up to 6 posts");
    expect(postPreview([{ channels: ["INSTAGRAM_POST"] }], 40)).toBe("1 idea × 1 channel = up to 1 post");
    expect(postPreview([{ channels: ["A", "B", "C"] }, { channels: ["D"] }], 6)).toBe("2 ideas × 4 channels = up to 6 posts");
    expect(postPreview([{ channels: [] }], 40)).toBeNull();
    expect(postPreview([], 40)).toBeNull();
  });
});

describe("listKey", () => {
  const k = (key: string, over: Partial<{ ctrlKey: boolean; altKey: boolean; metaKey: boolean; isComposing: boolean }> = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, ...over });
  it("maps S, Z, D, x, Enter and the arrows on a focused card", () => {
    expect(listKey(k("s"), true)).toBe("shortlist");
    expect(listKey(k("Z"), true)).toBe("snooze");
    expect(listKey(k("d"), true)).toBe("dismiss");
    expect(listKey(k("x"), true)).toBe("select");
    expect(listKey(k("Enter"), true)).toBe("expand");
    expect(listKey(k("ArrowDown"), true)).toBe("next");
    expect(listKey(k("ArrowUp"), true)).toBe("prev");
    expect(listKey(k("q"), true)).toBeNull();
  });

  it("ignores keys off a card (a field, a button, a menu), while composing, and with a modifier", () => {
    expect(listKey(k("s"), false)).toBeNull();
    expect(listKey(k("s", { isComposing: true }), true)).toBeNull();
    expect(listKey(k("s", { ctrlKey: true }), true)).toBeNull();
    expect(listKey(k("d", { metaKey: true }), true)).toBeNull();
    expect(listKey(k("ArrowDown", { altKey: true }), true)).toBeNull();
  });
});

describe("doneText", () => {
  it("says what happened to how many", () => {
    expect(doneText("shortlist", 1)).toBe("Shortlisted 1 idea");
    expect(doneText("snooze", 4)).toBe("Snoozed 4 ideas");
  });
});

describe("refused requests", () => {
  it("reads the ids a problem names and says which ideas stopped it", async () => {
    const { problemIds, refusalText } = await import("@/components/agents/drawer/idea-actions");
    expect(problemIds({ ids: ["a", 1, "b"] })).toEqual(["a", "b"]);
    expect(problemIds(null)).toEqual([]);
    const titles: Record<string, string> = { a: "Oak care", b: "Linen", c: "Rugs", d: "Lamps" };
    expect(refusalText(409, ["a"], (id) => titles[id])).toBe("Nothing was changed: “Oak care” can't take this now (planned, waiting in a workflow, or past its window).");
    expect(refusalText(409, ["a", "b", "c", "d"], (id) => titles[id])).toContain("“Oak care”, “Linen”, “Rugs” and 1 more");
    expect(refusalText(409, [], () => undefined)).toBe("Nothing was changed: an idea changed meanwhile. The list is up to date now.");
    expect(refusalText(404, ["x"], () => undefined)).toContain("some of these ideas are no longer there");
    expect(refusalText(403, [], () => undefined)).toBe("Couldn't update these ideas. Your role may not allow it.");
  });
});

describe("keyDecision", () => {
  it("acts at once on S and D, opens the Snooze menu on Z, and does nothing a card doesn't offer", () => {
    expect(keyDecision("shortlist", ["shortlist", "snooze", "dismiss"])).toEqual({ kind: "act", body: { action: "shortlist" } });
    expect(keyDecision("dismiss", ["dismiss"])).toEqual({ kind: "act", body: { action: "dismiss" } });
    expect(keyDecision("snooze", ["shortlist", "snooze"])).toEqual({ kind: "snoozeMenu" });
    expect(keyDecision("snooze", ["dismiss", "archive"])).toBeNull(); // past its window
    expect(keyDecision("shortlist", [""])).toBeNull(); // planned, held, or no content.create
  });
});
