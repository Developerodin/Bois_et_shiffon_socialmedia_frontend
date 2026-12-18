// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
const send = vi.hoisted(() => vi.fn(async (..._: unknown[]) => ({})));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: send }));

import { ReleasePanel } from "@/components/workspace/release-panel";

const BLOCKERS = [{ check: "Brand voice", note: "Says cheap" }];
const release = (over: object = {}) => ({
  latestVersion: 3, approvalValid: false, approveRefusal: null,
  requirements: { provider: "INSTAGRAM", needsImage: true, minImages: 1, maxImages: 10, needsVideo: false, needsBoard: false },
  accounts: [], decisions: [], attempts: [], productIssues: [], campaign: null, approvalBlockers: BLOCKERS, ...over,
});
const show = (perms: string[], over: object = {}, status = "DRAFT_REVIEW") => {
  job.data = release(over);
  return render(<ReleasePanel base="/b" id="p1" status={status} version={3} packageHash="h3" qualityBlocked={true} perms={perms} onChanged={() => {}} />);
};
const posts = () => send.mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === "POST").map((c) => JSON.parse((c[1] as { body: string }).body));
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const APPROVER = ["content.approve"];
const FULL = ["content.approve", "rules.approve"];

beforeEach(() => send.mockClear());
afterEach(cleanup);

describe("an agent's draft that failed its quality check", () => {
  it("names the blockers and offers the three decisions to someone who may approve anyway", () => {
    show(FULL);
    expect(screen.getByRole("list", { name: "Issues" }).textContent).toContain("Brand voice: Says cheap");
    expect(button("Approve anyway")).not.toBeNull();
    expect(button("Request changes")).not.toBeNull();
    expect(button("Reject")).not.toBeNull();
    expect(button(/^Approve v/)).toBeNull();
  });

  it("asks for a reason first, then approves past the check and puts focus on the section", async () => {
    show(FULL);
    fireEvent.click(button("Approve anyway")!);
    expect(screen.getByRole("alert").textContent).toBe("Say why it can go out anyway.");
    expect(posts()).toEqual([]);
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "The client asked for it" } });
    fireEvent.click(button("Approve anyway")!);
    await waitFor(() => expect(document.activeElement?.id).toBe("release-h"));
    expect(posts()).toEqual([expect.objectContaining({ action: "decide", verdict: "APPROVED", override: true, note: "The client asked for it", version: 3, packageHash: "h3" })]);
  });

  it("without rules.approve: only Request changes and Reject, with the reason", () => {
    show(APPROVER);
    expect(button("Approve anyway")).toBeNull();
    expect(button("Request changes")).not.toBeNull();
    expect(button("Reject")).not.toBeNull();
    expect(screen.getByText(/Your role can’t approve past a failed quality check/)).toBeTruthy();
    expect(screen.queryByText(/signing off/)).toBeNull();
  });

  it("an issue nobody can approve past leaves no Approve anyway", () => {
    show(FULL, { productIssues: [{ productId: "x", kind: "price", message: "Wrong price", refuses: true, overridable: false }] });
    expect(button("Approve anyway")).toBeNull();
    expect(screen.getByText(/can’t be approved anyway/)).toBeTruthy();
  });

  it("shows no buttons without content.approve, says who decides", () => {
    show([]);
    expect(button("Reject")).toBeNull();
    expect(screen.getByText(/An approver decides whether it can go out anyway/)).toBeTruthy();
  });

  it("no finished check: no buttons, being checked; sent back: says so; an older server: the older line", () => {
    job.data = release({ approvalBlockers: null });
    const draft = (qualityBlocked: boolean) => <ReleasePanel base="/b" id="p1" status="DRAFT_REVIEW" version={3} qualityBlocked={qualityBlocked} perms={FULL} onChanged={() => {}} />;
    const { rerender } = render(draft(false));
    expect(screen.getByText(/v3 is being checked/)).toBeTruthy();
    expect(button("Reject")).toBeNull();
    job.data = release({ approvalBlockers: null, decisions: [{ id: "d", verdict: "CHANGES_REQUESTED", note: "x", by: "Asha", at: "2026-12-16T10:00:00Z", current: false, version: 3, override: null }] });
    rerender(draft(true));
    expect(screen.getByText(/Changes were asked for on v3/)).toBeTruthy();
    job.data = release({ approvalBlockers: undefined });
    rerender(draft(true));
    expect(screen.getByText(/A new draft goes back to the approver/)).toBeTruthy();
  });

  it("says in the history that the approved older version is on hold", () => {
    show(FULL, { decisions: [{ id: "d", verdict: "APPROVED", note: null, by: "Asha", at: "2026-12-16T10:00:00Z", current: false, version: 1, override: null }] });
    expect(screen.getByText("On hold: v3 is newer")).toBeTruthy();
    expect(screen.queryByText("no longer valid")).toBeNull();
  });
});

describe("what the product checks add to a person's draft", () => {
  const person = { approvalBlockers: null, checkOptional: true };
  const draft = (issue: object) => {
    job.data = release({ ...person, productIssues: [issue] });
    return render(<ReleasePanel base="/b" id="p1" status="AWAITING_APPROVAL" version={3} packageHash="h3" qualityBlocked={false} perms={FULL} onChanged={() => {}} />);
  };
  it("a price nothing matches only informs: approved with no note", async () => {
    draft({ productId: "x", kind: "price", message: "The price 40 € matches no product", refuses: false, overridable: false });
    expect(screen.getByRole("list", { name: "Issues" }).textContent).toBe("The price 40 € matches no product");
    expect(screen.getByText("Needed to request changes or reject.")).toBeTruthy();
    fireEvent.click(button("Approve v3")!);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]).not.toHaveProperty("override");
  });
  it("a discount with no offer behind it stops approval, with no way past it, and starts the note", () => {
    draft({ kind: "offer", message: "The text says -20 % but no offer gives it", refuses: true, overridable: false });
    expect((button("Approve v3") as HTMLButtonElement).disabled).toBe(true);
    expect(button("Approve anyway")).toBeNull();
    expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toContain("no offer gives it");
  });
});

describe("what the server refuses whoever approves", () => {
  const ready = (code: string, message: string) => ({ readiness: { ready: false, blockers: [{ code: "approval", message: "x", action: "approve" }, { code, message, action: "shorten" }] } });
  const shown = (name: string | RegExp) => (button(name) as HTMLButtonElement).disabled;
  const body = (caption: string) => ({ hook: "", caption, hashtags: [], slides: [], script: [], pinTitle: "", altText: "" });
  const person = (over: object, props: object = {}) => {
    job.data = release({ approvalBlockers: null, checkOptional: true, ...over });
    return render(<ReleasePanel base="/b" id="p1" status="AWAITING_APPROVAL" version={3} packageHash="h3" qualityBlocked={false} perms={FULL} onChanged={() => {}} {...props} />);
  };
  it("turns Approve anyway off over a platform limit, and says which", () => {
    show(FULL, ready("hashtagsOver", "Instagram takes 5 hashtags at most. Edit the post first."));
    expect(shown("Approve anyway")).toBe(true);
    expect(shown("Request changes")).toBe(false);
    expect(screen.getByText("Instagram takes 5 hashtags at most. Edit the post first.")).toBeTruthy();
  });
  it("turns Approve off for a reel with no video, an empty caption and a text over the limit", () => {
    const reel = { provider: "INSTAGRAM", needsImage: false, minImages: 0, maxImages: 0, needsVideo: true, needsBoard: false };
    person({ requirements: reel, hasVideo: false });
    expect(shown("Approve v3")).toBe(true);
    expect(screen.getByText("This reel has no video yet. Add it first.")).toBeTruthy();
    cleanup();
    person({}, { channel: "INSTAGRAM_POST", draftBody: body("  ") });
    expect(shown("Approve v3")).toBe(true);
    expect(screen.getByText("The caption is empty. Edit the post first.")).toBeTruthy();
    cleanup();
    // Posted by hand: readiness names no limit, so the posted text is counted as X counts it.
    const x = (n: number) => person({ requirements: { ...reel, provider: null, needsVideo: false }, posted: { text: "x".repeat(n) } }, { channel: "X_POST", draftBody: body("x".repeat(n)) });
    x(5001);
    expect(shown("Approve v3")).toBe(true);
    expect(screen.getByText("The text is over this channel's 5000-character limit.")).toBeTruthy();
    for (const n of [281, 5000]) {
      cleanup();
      x(n); // needs X Premium: a note, never a stop
      expect(shown("Approve v3")).toBe(false);
    }
  });
  it("leaves Approve on for what can still be fixed after approval, and for another version's reasons", () => {
    person(ready("addPicture", "This channel needs an image"));
    expect(shown("Approve v3")).toBe(false);
    cleanup();
    person({ ...ready("textOver", "Too long"), latestVersion: 2 });
    expect(shown("Approve v3")).toBe(false);
  });
  it("says nothing about a new draft in the moment after Approve anyway", () => {
    show(FULL, { approvalValid: true, approvalBlockers: null });
    expect(screen.queryByText(/A new draft goes back|being checked|Approval opens/)).toBeNull();
  });
});

describe("Approve anyway on a blocked draft", () => {
  it("names no date in the line about what is approved", () => {
    show(FULL, { scheduledFor: "2026-12-21T10:50:00Z", date: { timeZone: "Europe/Paris" }, goesOut: { channel: "Instagram", account: "@bois" } });
    expect(screen.getByTestId("approval-summary").textContent).toBe("You're approving v3 to go out on Instagram @bois.");
  });
  it("says why it is off: a picture that didn't show, or a kept video not confirmed", () => {
    job.data = release();
    render(<ReleasePanel base="/b" id="p1" status="DRAFT_REVIEW" version={3} packageHash="h3" qualityBlocked perms={FULL} onChanged={() => {}} mediaReady={false} />);
    expect((button("Approve anyway") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Every picture has to show/)).toBeTruthy();
    cleanup();
    show(FULL, { requirements: { provider: "INSTAGRAM", needsImage: false, minImages: 0, maxImages: 0, needsVideo: true, needsBoard: false }, hasVideo: true, videoCarried: true });
    expect((button("Approve anyway") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Tick “Keep this video”/)).toBeTruthy();
  });
});
