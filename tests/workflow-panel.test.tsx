// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { WorkflowView } from "@/shared";

const view = vi.hoisted(() => ({ w: null as unknown }));
vi.mock("@/components/workflow/api", () => ({ useWorkflow: () => ({ data: view.w, failed: false, reload: vi.fn() }), workflowUrl: () => "/w", wasJustStarted: () => false }));
vi.mock("@/components/workflow/workflow-activity-feed", () => ({ WorkflowActivityFeed: () => null }));
vi.mock("@/components/workspace/use-job", async (orig) => ({ ...(await orig<object>()), useBrandData: () => ({ data: [], failed: false }) }));
vi.mock("@/components/shell/use-plan-credits", () => ({ useRunPrice: () => null }));
vi.mock("@/components/shell/brand-zone", async (orig) => ({ ...(await orig<object>()), useBrandTimes: () => ({ fmt: (d: string) => d }) }));

import { clearToasts, currentToasts, toast } from "@/components/ui/toast";
import { WorkflowDialog } from "@/components/workflow/workflow-panel";

const plan = (over: Partial<WorkflowView> = {}): WorkflowView => ({
  id: "w1", status: "REVIEW_PLAN", source: "web-wizard", createdAt: "2026-12-17T00:00:00Z", stages: [], posts: { PLANNED: 30 },
  input: { requestId: "r", source: "web-wizard", targets: [{ channel: "INSTAGRAM_POST", connectionId: "ig" }], productMode: "none" },
  review: { gate: "plan", ideas: [], posts: [], products: [] }, ...over,
});
const show = (w: WorkflowView) => {
  view.w = w;
  render(<WorkflowDialog base="/api/v1/workspaces/w/brands/b" workflowId={w.id} canRun accounts={new Map()} open onOpenChange={() => {}} />);
};
afterEach(cleanup);

it("the plan's review says the post limit cut it, only when the server says so", () => {
  const note = "This plan stopped at 30 posts. Ideas without a post went back to your list.";
  show(plan({ limitReached: true }));
  expect(document.body.textContent).toContain(note);
  cleanup();
  // An older server sends nothing.
  for (const w of [plan(), plan({ limitReached: false })]) {
    show(w);
    expect(document.body.textContent).not.toContain("stopped at 30");
    cleanup();
  }
});

it("shows no toast of a workflow while its window is open; other toasts stay, and its own show again once closed", () => {
  const done = (title: string, workflowId?: string) => toast({ title, tone: "success", workflowId });
  const titles = () => currentToasts().map((t) => t.title);
  clearToasts();
  done("already up", "w1");
  done("another workflow", "w2");
  show(plan());
  expect(titles()).toEqual(["another workflow"]);
  done("during", "w1");
  done("a plain run");
  expect(titles()).toEqual(["another workflow", "a plain run"]);
  cleanup();
  done("after", "w1");
  expect(titles()).toEqual(["another workflow", "a plain run", "after"]);
  clearToasts();
});
