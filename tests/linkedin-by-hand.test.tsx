// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Where LinkedIn's "by hand" shows: the opened post, the Post Preview and Analytics, with a Page, without one and on a post already out. */
const m = vi.hoisted(() => ({ item: null as unknown, release: null as unknown, request: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/settings/api", async (original) => {
  const real = await original<typeof import("@/components/settings/api")>();
  return { ...real, request: m.request, settingsApi: { ...real.settingsApi, connections: () => m.request("/connections") } };
});
vi.mock("@/components/workspace/use-job", async (original) => ({
  ...(await original<object>()),
  useBrandData: () => ({ data: [m.item], failed: false, reload: async () => {} }),
  useJob: () => ({ data: m.release, failed: false, slow: false, reload: async () => {} }),
}));
vi.mock("@/components/workspace/peek", async (original) => ({ ...(await original<object>()), usePeekTitle: () => {} }));
vi.mock("@/components/workspace/post-review/review-header", () => ({ ReviewHeader: () => null }));
vi.mock("@/components/workspace/post-review/preview-section", () => ({ PreviewSection: () => null, previewKind: () => "none" }));
vi.mock("@/components/workspace/post-review/checks-section", () => ({ ChecksSection: () => null, goToSection: () => {} }));
vi.mock("@/components/workflow/post-timeline", () => ({ PostTimeline: () => null }));
vi.mock("@/components/workspace/release-panel", async (original) => ({ ...(await original<object>()), ReleasePanel: () => null }));

import { AnalyticsView } from "@/components/social/analytics/analytics-view";
import { ContentView } from "@/components/workspace/content-panels";
import { PostPreviewPage } from "@/components/workspace/post-preview/preview-page";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  m.request.mockImplementation(() => new Promise(() => {}));
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
  vi.unstubAllGlobals();
});

// The server says it for each post: one the app published stays so after its Page is disconnected, and one a person
// posted stays by hand after a Page is connected. The post's screens follow that word, never the channel's.
const CASES: [string, string, boolean][] = [
  ["LINKEDIN_POST", "APPROVED", false],
  ["LINKEDIN_POST", "APPROVED", true],
  ["LINKEDIN_POST", "PUBLISHED", false],
  ["LINKEDIN_POST", "PUBLISHED", true],
  ["X_POST", "PUBLISHED", true],
];

describe("a post's by-hand line", () => {
  it.each(CASES)("the opened post: %s %s, by hand %s", (channel, status, byHand) => {
    const body = { hook: "", caption: "Oak.", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" };
    m.item = { id: "p1", title: "Oak", channel, status, scheduledFor: null, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null, latest: { version: 1, packageHash: "h", body, photoUrls: [] } };
    m.release = { latestVersion: 1, decisions: [], attempts: [], requirements: { provider: byHand ? null : "LINKEDIN" }, posted: { text: "Oak." } };
    render(<ContentView base="/api/v1/workspaces/w/brands/b" perms={[]} id="p1" reelsOn={false} brandId="b" />);
    expect(screen.getByText(/^As it posts on/)).toBeTruthy();
    expect(!!screen.queryByText(/^Posted by hand: copy this text/)).toBe(byHand);
  });

  it.each(CASES)("the Post Preview: %s %s, by hand %s", async (channel, status, byHand) => {
    m.request.mockImplementation(async (url: string) =>
      url.includes("/preview")
        ? {
            item: { id: "p1", title: "Oak", channel, status, studio: false, scheduledFor: null, plannedBoardName: null, connectionId: null },
            brandName: "Oak & Co", accounts: [], versions: [{ version: 1, state: "none" }], attempts: [], byHand,
            version: { version: 1, state: "none", latest: true, quality: null, readiness: null, timeZone: "UTC", text: "Oak.", frames: [], story: null, video: null, pictures: [], fields: { platform: channel === "X_POST" ? "x" : "linkedin", text: "Oak.", pictures: [] } },
          }
        : new Promise(() => {}));
    render(<PostPreviewPage workspaceId="w" brandId="b" postId="p1" perms={[]} />);
    await screen.findByText("Version");
    expect(!!screen.queryByText(/^By hand: nothing goes out on its own/)).toBe(byHand);
  });
});

describe("the Post Preview of a post planned for a Page that can't take it", () => {
  const open = async (channel: string, connectionId: string | null, attempts: object[] = []) => {
    const provider = channel === "LINKEDIN_POST" ? "LINKEDIN" : "THREADS";
    m.request.mockImplementation(async (url: string) =>
      url.includes("/preview")
        ? {
            item: { id: "p1", title: "Post", channel, status: "APPROVED", studio: false, scheduledFor: null, plannedBoardName: null, connectionId },
            brandName: "Brand name", accounts: [{ id: "a", displayName: "Oak Page", provider }, { id: "b", displayName: "Elm Page", provider }], versions: [{ version: 1, state: "approvedCurrent" }], attempts, byHand: false,
            version: { version: 1, state: "approvedCurrent", latest: true, quality: null, readiness: { ready: true, blockers: [] }, timeZone: "UTC", text: "Hi.", frames: [], story: null, video: null, pictures: [], fields: { platform: channel === "LINKEDIN_POST" ? "linkedin" : "threads", text: "Hi.", picture: null, pictures: [] } },
          }
        : new Promise(() => {}));
    render(<PostPreviewPage workspaceId="w" brandId="b" postId="p1" perms={[]} />);
    await screen.findByText("Version", { selector: "dt" });
    return { named: screen.queryAllByText(/Oak Page/, { ignore: "option" }).length > 0, ready: !!screen.queryByText("Ready to publish"), gone: !!screen.queryByText(/^The Page this post was planned for/), picked: (screen.getByRole("combobox", { name: "Account" }) as HTMLSelectElement).value };
  };
  it("never names another Page nor says it is ready; LinkedIn only", async () => {
    expect(await open("LINKEDIN_POST", "gone")).toEqual({ named: false, ready: false, gone: true, picked: "" });
    cleanup();
    expect(await open("LINKEDIN_POST", "a")).toEqual({ named: true, ready: true, gone: false, picked: "a" });
    cleanup();
    expect(await open("LINKEDIN_POST", null)).toMatchObject({ named: false, gone: false, picked: "" });
    cleanup();
    expect(await open("LINKEDIN_POST", "gone", [{ status: "PUBLISHED", at: "2026-12-01T09:00:00Z", version: 1 }])).toMatchObject({ named: false, gone: false });
    cleanup();
    expect(await open("THREADS_POST", "gone")).toEqual({ named: true, ready: true, gone: false, picked: "a" });
  });
});

describe("LinkedIn in Analytics", () => {
  const open = (status?: string) => {
    m.request.mockImplementation(async (url: string) => (url === "/connections" ? { providers: [], connections: status ? [{ id: "l", provider: "LINKEDIN", status, displayName: "Oak" }] : [] } : new Promise(() => {})));
    render(<AnalyticsView base="/b" workspaceId="w" brandId="b" canSeeConnections account="linkedin" days={28} />);
    // Nothing is claimed until the connections are read.
    expect(screen.queryByText(/published by hand|aren't here yet/)).toBeNull();
    return screen.findByRole("region", { name: /published by hand|aren't here yet/ });
  };
  const report = () => screen.getByRole("region", { name: "LinkedIn analytics" }).textContent!;

  it("a Page that stopped working needs reconnecting; a working one is named", async () => {
    expect((await open("ERROR")).textContent).toContain("numbers aren't here yet");
    expect(report()).toContain("Needs reconnect");
    cleanup();
    await open("ACTIVE");
    expect(report()).toContain("Oak");
    expect(report()).toContain("Connected");
  });
  it("without a Page it is published by hand", async () => {
    expect((await open()).textContent).toContain("LinkedIn is published by hand");
    expect(report()).toContain("Manual publishing");
  });
});
