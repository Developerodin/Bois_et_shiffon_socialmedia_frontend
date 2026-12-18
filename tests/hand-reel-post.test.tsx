// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const list = vi.hoisted(() => ({ items: [] as unknown[], release: null as unknown }));
const went = vi.hoisted(() => ({ to: [] as string[] }));

vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/workspace/use-job", async (original) => ({
  ...(await original<object>()),
  useBrandData: () => ({ data: list.items, failed: false, reload: async () => {} }),
  useJob: () => ({ data: list.release, failed: false, slow: false, reload: async () => {} }),
}));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC" }) }));
vi.mock("@/components/workspace/peek", async (original) => ({ ...(await original<object>()), usePeekTitle: () => {} }));
vi.mock("@/components/workspace/post-review/review-header", () => ({ ReviewHeader: () => null }));
vi.mock("@/components/workspace/post-date-field", () => ({ AddDateButton: () => null, PostDateRow: () => null, deletable: () => false }));
vi.mock("@/components/workspace/post-review/preview-section", () => ({ PreviewSection: () => null, previewKind: () => "none" }));
vi.mock("@/components/workspace/post-review/brief-section", () => ({ BriefSection: () => null }));
vi.mock("@/components/workspace/post-review/checks-section", () => ({ ChecksSection: () => null, goToSection: (id: string) => void went.to.push(id) }));
vi.mock("@/components/workflow/post-timeline", () => ({ PostTimeline: () => null }));
vi.mock("@/components/workspace/post-review/draft-section", () => ({ DraftSection: () => null }));
vi.mock("@/components/workspace/release-panel", async (original) => ({ ...(await original<object>()), ReleasePanel: () => null }));

import { ContentView } from "@/components/workspace/content-panels";

/** A reel a person planned from an idea: no writing agent takes it, so the opened post offers none and names the person's next step. */
const reel = (over: object) => ({ id: "p1", title: "Oak", channel: "INSTAGRAM_REEL", status: "PLANNED", scheduledFor: null, pillar: null, brief: { handReel: true }, opportunity: null, publishIssue: null, publishError: null, latest: null, ...over });
const draft = (over: object = {}) => ({ version: 1, body: { caption: "Hello" }, ...over });
const open = (over: object, release: object | null = null) => {
  list.items = [reel(over)];
  list.release = release && { decisions: [], attempts: [], ...release };
  render(<ContentView base="/api/v1/workspaces/w/brands/b" perms={["content.create", "agents.run"]} id="p1" reelsOn={false} brandId="b" />);
};
const noWriter = () => expect(screen.queryByRole("button", { name: /Brief|Creator|Rewrite/ })).toBeNull();

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  went.to = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ContentView: the step line", () => {
  it("says the steps and the one the post is at", () => {
    open({ status: "AWAITING_APPROVAL", brief: null, opportunity: { title: "Oak care" }, latest: draft() });
    const steps = within(screen.getByRole("list", { name: "Where this post is" })).getAllByRole("listitem");
    expect(steps.map((s) => s.textContent)).toEqual(["Idea, done", "Planned, done", "Brief, done", "Draft, done", "Check, done", "Approval, now"]);
    expect(steps.filter((s) => s.getAttribute("aria-current") === "step")).toEqual([steps[5]]);
    expect(screen.getByText("Waiting for approval")).toBeTruthy();
  });
  it("adds what the post waits for, as Track does", () => {
    open({ status: "PLANNED", brief: null });
    expect(screen.getByText("Waiting for a brief")).toBeTruthy();
    expect(screen.queryByText("Idea, done")).toBeNull();
  });
});

describe("ContentView: a reel planned by hand", () => {
  it.each(["PLANNED", "BRIEF_READY"])("asks for the caption, then the video (%s)", (status) => {
    open({ status });
    expect(screen.getByText(/Write the caption, then add your video/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Write the caption" })).toBeTruthy();
    noWriter();
  });
  it("leads to the video once the caption is saved", () => {
    open({ status: "DRAFT_REVIEW", latest: draft() }, { hasVideo: false });
    screen.getByRole("button", { name: "Add your video" }).click();
    expect(went.to).toEqual(["release-h"]);
    noWriter();
  });
  it("goes on to the quality check once it has its video", () => {
    open({ status: "DRAFT_REVIEW", latest: draft() }, { hasVideo: true });
    expect(screen.queryByRole("button", { name: "Add your video" })).toBeNull();
    expect(screen.getByRole("button", { name: /Run the quality check/ })).toBeTruthy();
  });
  it("keeps a problem to fix beside the missing video, and offers no rewrite", () => {
    const check = { overall: "BLOCKER", results: [{ check: "Product accuracy", status: "blocker", note: "No." }] };
    open({ status: "DRAFT_REVIEW", needsAttention: true, latest: draft({ check }) }, { hasVideo: false });
    expect(screen.getByRole("button", { name: "Fix it yourself" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add your video" })).toBeTruthy();
    noWriter();
  });
  it("asks only for the video when that is the check's one blocker", () => {
    const check = { overall: "BLOCKER", results: [{ check: "Video", status: "blocker", note: "The reel has no video.", person: true }] };
    open({ status: "DRAFT_REVIEW", latest: draft({ check }) }, { hasVideo: false });
    expect(screen.getByText(/Next: add your video/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fix it yourself" })).toBeNull();
  });
});
