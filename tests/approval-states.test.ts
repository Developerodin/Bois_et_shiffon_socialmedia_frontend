import { describe, expect, it } from "vitest";
import { approvalMark, decisionWaits, type ReleaseSummary } from "@/components/workspace/post-review/review-state";

type D = ReleaseSummary["decisions"][number];
const d = (verdict: D["verdict"], version: number | null, over: Partial<D> = {}): D => ({ verdict, version, current: false, ...over });
const mark = (which: number, decisions: D[], latestVersion = 3) => approvalMark(decisions[which]!, { latestVersion, decisions });

describe("an approval that doesn't hold", () => {
  it("is on hold while only a newer version stands in its way, even after that one was rejected", () => {
    expect(mark(0, [d("APPROVED", 1)])).toBe("On hold: v3 is newer");
    expect(mark(1, [d("REJECTED", 3), d("APPROVED", 1)])).toBe("On hold: v3 is newer");
  });
  it("is no longer valid for any other reason", () => {
    expect(mark(1, [d("CHANGES_REQUESTED", 1), d("APPROVED", 1)])).toBe("no longer valid");
    expect(mark(0, [d("APPROVED", 3)])).toBe("no longer valid");
    expect(mark(0, [d("APPROVED", null)])).toBe("no longer valid");
  });
  it("has no mark while it holds, also through a copy of its version", () => {
    expect(mark(0, [d("APPROVED", 3, { current: true })])).toBeNull();
    expect(mark(1, [d("APPROVED", 4, { current: true, carriedFrom: 1 }), d("APPROVED", 1)], 4)).toBeNull();
  });
});

describe("Go to approval", () => {
  const r = (approvalBlockers?: unknown[] | null) => ({ latestVersion: 3, approvalValid: false, decisions: [], approvalBlockers }) as ReleaseSummary;
  it("only where a decision waits for this person", () => {
    expect(decisionWaits("AWAITING_APPROVAL", r(null), true)).toBe(true);
    expect(decisionWaits("DRAFT_REVIEW", r([]), true)).toBe(true);
    expect(decisionWaits("DRAFT_REVIEW", r(null), true)).toBe(false);
    expect(decisionWaits("DRAFT_REVIEW", r(undefined), true)).toBe(false);
    expect(decisionWaits("APPROVED", r(null), true)).toBe(false);
    expect(decisionWaits("AWAITING_APPROVAL", r(null), false)).toBe(false);
  });
});
