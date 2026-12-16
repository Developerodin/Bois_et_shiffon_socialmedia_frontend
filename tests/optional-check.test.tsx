// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn(async (..._: unknown[]) => ({})));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: send }));

import { checkBadge } from "@/components/agents/drawer/creator-outputs";
import { qualityGroups } from "@/components/agents/drawer/drawer-lists";
import { statusText, type ContentItem } from "@/components/workspace/content-panels";
import { ChecksSection } from "@/components/workspace/post-review/checks-section";
import { afterSave } from "@/components/workspace/release";
import { isBlockedDraft, postStepLine, stageHint, workflowCounts } from "@/lib/agent-workflow";
import { timelineSteps } from "@/lib/post-timeline";

const BLOCKER = { overall: "BLOCKER", results: [{ check: "Tone", status: "blocker", note: "Too loud" }] };
const item = (over: object = {}, latest: object = {}) =>
  ({ id: "p1", title: "Oak", channel: "FACEBOOK_POST", status: "AWAITING_APPROVAL", brief: null, publishIssue: null, latest: { version: 2, check: null, checkOptional: true, ...latest }, ...over }) as unknown as ContentItem;
const checks = (i: ContentItem, canEdit = true) => <ChecksSection base="/b" item={i} canEdit={canEdit} canApprove canSeeConnections onEdit={() => {}} onChanged={() => {}} />;
const run = () => screen.queryByRole("button", { name: /Run quality check|Starting|Checking/ });
const LINE = "Quality check is optional for posts you write";
const posts = () => send.mock.calls.filter((c) => String(c[0]) === "/b/content/p1").map((c) => JSON.parse((c[1] as { body: string }).body));

beforeEach(() => send.mockClear());
afterEach(cleanup);

describe("the checks of a draft a person wrote", () => {
  it("says the check is optional and runs it once, keeping focus on the button, until the result is there", async () => {
    const { rerender } = render(checks(item()));
    expect(screen.getByText(LINE)).toBeTruthy();
    const button = run()!;
    button.focus();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText("Checking v2. The result shows here by itself.")).toBeTruthy());
    fireEvent.click(button);
    expect(posts()).toEqual([{ action: "rewrite", version: 2 }]);
    expect(document.activeElement).toBe(button);
    rerender(checks(item({}, { check: BLOCKER })));
    expect(run()).toBeNull();
    expect(screen.getByText("Too loud")).toBeTruthy();
    expect(screen.getByText(LINE)).toBeTruthy();
  });

  it("has no button for someone who can't edit, nor once approved, and nothing of it on an agent's draft", () => {
    render(checks(item(), false));
    expect(screen.getByText(LINE)).toBeTruthy();
    expect(run()).toBeNull();
    cleanup();
    render(checks(item({ status: "APPROVED" })));
    expect(run()).toBeNull();
    cleanup();
    render(checks(item({}, { checkOptional: undefined, check: BLOCKER })));
    expect(screen.queryByText(LINE)).toBeNull();
  });
});

describe("a check that doesn't ask for anything", () => {
  it("marks an agent's blocked draft only while it is in review, and never a person's", () => {
    const agent = { checkOptional: false, check: BLOCKER };
    expect(isBlockedDraft(item({ status: "DRAFT_REVIEW" }, agent))).toBe(true);
    expect(statusText(item({ status: "DRAFT_REVIEW" }, agent))).toBe("Needs fixes");
    expect(isBlockedDraft(item({ status: "APPROVED" }, agent))).toBe(false);
    expect(statusText(item({ status: "APPROVED" }, agent))).toBe("Approved");
    expect(isBlockedDraft(item({ status: "DRAFT_REVIEW" }, { check: BLOCKER }))).toBe(false);
    expect(statusText(item({}, { check: BLOCKER }))).toBe("Awaiting approval");
  });

  it("doesn't count a person's draft as waiting for the check, and lists it apart from what passed", () => {
    const sentBack = item({ status: "DRAFT_REVIEW" });
    expect(workflowCounts(null, [sentBack]).toCheck).toBe(0);
    expect(stageHint(sentBack)).toBeNull();
    const groups = qualityGroups([item(), item({ id: "a" }, { checkOptional: false, check: { overall: "PASS", results: [] } })]);
    expect(groups.byPeople.map((p) => p.id)).toEqual(["p1"]);
    expect(groups.passed.map((p) => p.id)).toEqual(["a"]);
  });

  it("the step line leaves out a check that never ran", () => {
    const labels = (i: ContentItem) => postStepLine(i as never).steps.map((s) => s.label);
    expect(labels(item())).toEqual(["Planned", "Brief", "Draft", "Approval"]);
    expect(labels(item({}, { check: BLOCKER }))).toContain("Check");
    expect(labels(item({}, { checkOptional: undefined }))).toContain("Check");
  });

  it("the timeline's next step after waiting for approval is the approval, not a check it went past", () => {
    const stages = ["planned", "draft", "checked", "awaiting", "approved"].map((key) => ({ key, reached: !["checked", "approved"].includes(key), at: null }));
    expect(timelineSteps({ status: "AWAITING_APPROVAL", stages }).map((s) => s.label)).toEqual(["Planned", "Draft written", "Awaiting approval", "Approved"]);
  });

  it("says where a saved change goes", () => {
    expect(afterSave(true)).toBe("it needs approval again");
    expect(afterSave()).toBe("it goes through the quality check and needs approval again");
  });
});

describe("what an optional check found", () => {
  const red = /destructive|status-bad|warning/;
  it("reads as suggestions in neutral colours, never as fixes or blockers", () => {
    const { container } = render(checks(item({}, { check: BLOCKER })));
    expect(screen.getByText("Suggestions")).toBeTruthy();
    expect(screen.getByText(/1 suggestion$/)).toBeTruthy();
    expect(screen.getByLabelText("Suggestion")).toBeTruthy();
    expect(screen.queryByText(/Needs fixes|blocker/)).toBeNull();
    expect(container.innerHTML).not.toMatch(red);
  });
  it("stays a failed check on an agent's draft", () => {
    const { container } = render(checks(item({ status: "DRAFT_REVIEW" }, { checkOptional: false, check: BLOCKER })));
    expect(screen.getByText("Needs fixes")).toBeTruthy();
    expect(screen.getByLabelText("Blocker")).toBeTruthy();
    expect(container.innerHTML).toMatch(red);
  });
});

describe("when an optional check finishes", () => {
  const done = { check: { overall: "PASS", results: [] } };
  it("moves focus from the button to the section's heading and says so", () => {
    const { rerender } = render(checks(item()));
    run()!.focus();
    rerender(checks(item({}, done)));
    expect(document.activeElement?.id).toBe("checks-h");
    expect(screen.getByRole("status").textContent).toBe("Check finished.");
  });
  it("leaves focus where it is otherwise, and announces nothing for a check that was already there", () => {
    const { rerender } = render(checks(item()));
    run()!.focus();
    run()!.blur();
    rerender(checks(item({}, done)));
    expect(document.activeElement).toBe(document.body);
    cleanup();
    render(checks(item({}, done)));
    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("the check's badge on a draft in the Creator's drawer", () => {
  it("reads Suggestions for a person's draft, and nothing once an agent's blocked one was decided", () => {
    expect(checkBadge(item({}, { check: BLOCKER }))).toEqual({ text: "Suggestions", tone: "muted" });
    expect(checkBadge(item({}, { check: { overall: "PASS", results: [] } }))).toMatchObject({ tone: "good" });
    expect(checkBadge(item({ status: "DRAFT_REVIEW" }, { checkOptional: false, check: BLOCKER }))).toEqual({ text: "Revisions required", tone: "bad" });
    expect(checkBadge(item({ status: "APPROVED" }, { checkOptional: false, check: BLOCKER }))).toBeNull();
    expect(checkBadge(item())).toBeNull();
  });
});
