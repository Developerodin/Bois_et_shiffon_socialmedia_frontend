// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ items: [] as unknown[], release: null as unknown }));
vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/workspace/use-job", async (original) => ({
  ...(await original<object>()),
  useBrandData: () => ({ data: seen.items, failed: false, reload: async () => {} }),
  useJob: () => ({ data: seen.release, failed: false, slow: false, reload: async () => {} }),
}));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC" }) }));
vi.mock("@/components/workspace/peek", async (original) => ({ ...(await original<object>()), usePeekTitle: () => {} }));
vi.mock("@/components/workspace/post-review/review-header", () => ({ ReviewHeader: () => null }));
vi.mock("@/components/workspace/post-date-field", () => ({ AddDateButton: () => null, PostDateRow: () => null, deletable: () => false }));
vi.mock("@/components/workspace/post-review/preview-section", () => ({ PreviewSection: () => null, previewKind: () => "none" }));
vi.mock("@/components/workspace/post-review/checks-section", () => ({ ChecksSection: () => null }));
vi.mock("@/components/workflow/post-timeline", () => ({ PostTimeline: () => null }));
vi.mock("@/components/workspace/post-review/draft-section", () => ({ DraftSection: () => null }));
vi.mock("@/components/workspace/release-panel", async (original) => ({ ...(await original<object>()), ReleasePanel: () => null }));

import { ContentView } from "@/components/workspace/content-panels";

/** The drawer on an Instagram Reel ticked "Also for Facebook" before Facebook Reels were on: here the button also reaches a published one. */
const TO_MAKE = "Also for Facebook: its Facebook Reel isn’t made yet.";
const post = (over: object = {}) => ({ id: "p1", title: "Oak", channel: "INSTAGRAM_REEL", status: "PUBLISHED", scheduledFor: null, pillar: null, brief: { written: true, alsoFacebook: true }, opportunity: null, publishIssue: null, publishError: null, latest: { version: 2, body: { caption: "Oak" } }, ...over });
const open = (perms: string[], facebookReels: boolean, over: object = {}) => {
  seen.items = [post(over)];
  seen.release = { decisions: [], attempts: [], ...(facebookReels ? { facebookReels: true } : {}) };
  return render(<ContentView base="/api/v1/workspaces/w/brands/b" perms={perms} id="p1" reelsOn={false} brandId="b" />);
};
const button = () => screen.queryByRole("button", { name: "Make the Facebook Reel" });

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => (init?.method === "POST" ? new Response(JSON.stringify({ id: "fb1", repeated: false }), { status: 201, headers: { "content-type": "application/json" } }) : new Promise<Response>(() => {}))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ContentView: a reel meant for Facebook too", () => {
  it("makes it, and still leads to it once the mark is gone", async () => {
    const drawer = open(["content.create"], true);
    expect(screen.getByText(TO_MAKE)).toBeTruthy();
    fireEvent.click(button()!);
    await screen.findByRole("link", { name: "Open it" });
    seen.items = [post({ brief: { written: true } })];
    drawer.rerender(<ContentView base="/api/v1/workspaces/w/brands/b" perms={["content.create"]} id="p1" reelsOn={false} brandId="b" />);
    expect(screen.getByRole("link", { name: "Open it" }).getAttribute("href")).toBe("/calendar?post=fb1");
    expect(button()).toBeNull();
  });
  it("without the right to make posts: the line, no button", () => {
    open(["content.approve"], true);
    expect(screen.getByText(TO_MAKE)).toBeTruthy();
    expect(button()).toBeNull();
  });
  it("without the server's word, or on a Studio reel, today's line; not marked, nothing", () => {
    for (const [on, over] of [[false, {}], [true, { studio: true }]] as const) {
      open(["content.create"], on, over);
      expect(screen.getByText(/Facebook Reels are coming/)).toBeTruthy();
      expect(button()).toBeNull();
      cleanup();
    }
    open(["content.create"], true, { brief: { written: true } });
    expect(screen.queryByText(/Also for Facebook/)).toBeNull();
    expect(button()).toBeNull();
  });
});
