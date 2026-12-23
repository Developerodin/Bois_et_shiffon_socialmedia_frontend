// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A booked post whose channel was switched off since, and what X Premium and an account still to choose change on a post's screens. */
const m = vi.hoisted(() => ({ item: null as unknown, release: null as unknown, request: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/settings/api", async (original) => ({ ...(await original<object>()), request: m.request }));
vi.mock("@/components/workspace/use-job", async (original) => ({
  ...(await original<object>()),
  useBrandData: () => ({ data: [m.item], failed: false, reload: async () => {} }),
  useJob: (_url: string, o: { pick: (d: never) => unknown }) => ({ data: m.release && o.pick(m.release as never), failed: false, slow: false, reload: async () => {} }),
}));
vi.mock("@/components/workspace/peek", async (original) => ({ ...(await original<object>()), usePeekTitle: () => {}, PeekSlot: ({ children }: { children: unknown }) => children }));
vi.mock("@/components/workspace/post-review/preview-section", () => ({ PreviewSection: () => null, previewKind: () => "none" }));
vi.mock("@/components/workspace/post-review/checks-section", () => ({ ChecksSection: () => null, goToSection: () => {} }));
vi.mock("@/components/workflow/post-timeline", () => ({ PostTimeline: () => null }));
vi.mock("@/components/workspace/release-panel", async (original) => ({ ...(await original<object>()), ReleasePanel: () => null }));

import { ContentView, statusText, stepNote, type ContentItem } from "@/components/workspace/content-panels";
import { DraftEditor } from "@/components/workspace/draft-editor";
import { PostPreviewPage, textCount } from "@/components/workspace/post-preview/preview-page";
import { readinessPill, type Readiness } from "@/components/workspace/post-review/review-state";
import { ChannelText } from "@/components/workspace/channel-text";
import { badgeStatus, statusLabel } from "@/lib/post-labels";
import { SocialLanding } from "@/components/social/social-landing";
import { FeaturesProvider } from "@/components/shell/features";

const WHY = "This post won't go out at its time: posting to X is switched off for this workspace. Cancel the schedule and post it by hand.";
const LONG = "a".repeat(300);
const NOTE = "Over 280 characters needs X Premium.";
const post = (over: object = {}, caption = "Oak.") => ({
  id: "p1", title: "Oak", channel: "X_POST", status: "SCHEDULED", scheduledFor: "2027-01-05T09:00:00Z", pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null,
  latest: { version: 1, packageHash: "h", body: { hook: "", caption, hashtags: [], slides: [], script: [], pinTitle: "", altText: "" }, photoUrls: [] }, ...over,
}) as unknown as ContentItem;
const drawer = (wontGoOut: string | null, x: object = {}, caption?: string) => {
  m.item = post({ wontGoOut }, caption);
  m.release = { latestVersion: 1, approvalValid: true, decisions: [], attempts: [], requirements: { provider: "X" }, posted: { text: caption ?? "Oak." }, x };
  render(<ContentView base="/api/v1/workspaces/w/brands/b" perms={[]} id="p1" reelsOn={false} brandId="b" />);
};
const preview = async (over: object, version: object = {}) => {
  m.request.mockImplementation(async (url: string) =>
    url.includes("/preview")
      ? {
          item: { id: "p1", title: "Oak", channel: "X_POST", status: "SCHEDULED", studio: false, scheduledFor: null, plannedBoardName: null, connectionId: null },
          brandName: "Oak & Co", accounts: [], versions: [{ version: 1, state: "approvedCurrent" }], attempts: [], byHand: false,
          version: { version: 1, state: "approvedCurrent", latest: true, quality: null, readiness: { ready: true, blockers: [] }, timeZone: "UTC", text: LONG, frames: [], story: null, video: null, pictures: [], fields: { platform: "x", text: LONG, pictures: [] }, ...version }, ...over,
        }
      : new Promise(() => {}));
  render(<PostPreviewPage workspaceId="w" brandId="b" postId="p1" perms={[]} />);
  await screen.findByText("Version", { selector: "dt" });
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  m.request.mockImplementation(() => new Promise(() => {}));
  m.release = null;
});
afterEach(() => {
  cleanup();
  m.request.mockReset();
  vi.unstubAllGlobals();
});

describe("a booked post that won't go out", () => {
  it("its badge says so and stands out; one that will still reads Scheduled", () => {
    expect([statusText(post({ wontGoOut: WHY })), badgeStatus(post({ wontGoOut: WHY }))]).toEqual(["Won’t go out", "HOLD"]);
    expect([statusText(post()), badgeStatus(post({ wontGoOut: null }))]).toEqual(["Scheduled", "SCHEDULED"]);
    expect(statusLabel({ status: "SCHEDULED" })).toBe("Scheduled");
    expect([stepNote(post({ wontGoOut: WHY }) as never), stepNote(post() as never)]).toEqual(["Won’t go out", null]); // Track
  });

  it("the opened post says why", () => {
    drawer(WHY);
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(screen.getAllByText("Won’t go out").length).toBeGreaterThan(0);
    const said = screen.getAllByText("Scheduled").length;
    cleanup();
    drawer(null);
    expect(screen.getAllByText("Scheduled").length).toBeGreaterThan(said); // the badge, beside the step it is at
    expect(screen.queryByText("Won’t go out")).toBeNull();
  });

  it("the Post Preview says it and why", async () => {
    await preview({ wontGoOut: WHY });
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(screen.queryByText("Scheduled")).toBeNull();
    cleanup();
    await preview({});
    expect(screen.queryByText("Won’t go out")).toBeNull();
  });

  it("the Social page's next post says it", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    m.release = null;
    m.request.mockImplementation(async (url: string) => {
      if (url.endsWith("/content/summary")) return { channels: [{ channel: "X_POST", awaiting: 0, next: { id: "p1", title: "Oak", scheduledFor: "2027-01-05T09:00:00Z", status: "SCHEDULED", wontGoOut: WHY } }] };
      return new Promise(() => {});
    });
    m.item = post();
    m.release = { channels: [{ channel: "X_POST", awaiting: 0, next: { id: "p1", title: "Oak", scheduledFor: "2027-01-05T09:00:00Z", status: "SCHEDULED", wontGoOut: WHY } }] };
    render(<FeaturesProvider features={[]}><SocialLanding workspaceId="w" brandId="b" canSeeConnections={false} canManageConnections={false} blogOn={false} perms={[]} /></FeaturesProvider>);
    expect((await screen.findByRole("link", { name: /^X, next: Oak, .*, Won’t go out$/ })).textContent).toContain("Won’t go out");
  });
});

describe("over 280 characters with X Premium", () => {
  const editor = (premium: boolean) => {
    m.release = { x: { premium } };
    render(<DraftEditor url="/b/content/p1" item={post({ status: "APPROVED" }, LONG)} onSaved={() => {}} onCancel={() => {}} />);
  };
  it("the opened post, the editor, the preview and a new text ask for nothing; without it they do", async () => {
    for (const premium of [true, false]) {
      const said = () => {
        const found = screen.queryAllByText(NOTE).length > 0;
        const at280 = /300\s*\/\s*280/.test(document.body.textContent!);
        cleanup();
        return [found, at280];
      };
      drawer(null, { premium }, LONG);
      expect(said()).toEqual([!premium, !premium]);
      editor(premium);
      expect(said()).toEqual([!premium, !premium]);
      await preview({}, { premium });
      expect(said()).toEqual([!premium, !premium]);
      render(<ChannelText base="/b" channel="X_POST" id="t" label="Text" value={LONG} premium={premium} onChange={() => {}} onShortened={() => {}} onBusy={() => {}} />);
      expect(said()).toEqual([!premium, !premium]);
    }
    expect(textCount("X_POST", LONG)?.note).toBe(NOTE); // an older server: said, as before
  });
});

it("a post that only waits for a choice of account isn't ready, and isn't a fault", () => {
  const r = (...codes: string[]): Readiness => ({ ready: !codes.length, blockers: codes.map((code) => ({ code, message: code, action: null })) });
  expect(readinessPill("APPROVED", r("account"))).toEqual({ text: "Account to choose", tone: "warn" });
  expect(readinessPill("AWAITING_APPROVAL", r("approval", "account"))).toEqual({ text: "Account to choose", tone: "warn" });
  expect(readinessPill("APPROVED", r("account", "xLimit"))?.text).toBe("Publishing blocked");
  expect(readinessPill("AWAITING_APPROVAL", r("approval"))).toBeNull();
  expect(readinessPill("APPROVED", r())?.text).toBe("Ready to publish");
});

describe("one of several accounts' copies whose own account can't take it", () => {
  const says = { code: "account", message: "This post is for One, which needs reconnecting: it won't go out on its own.", action: null };
  const r: Readiness = { ready: false, blockers: [says] };
  it("its pill never asks to choose another account", () => {
    expect(readinessPill("APPROVED", r, { account: "One", draftOnly: false, ready: false })).toEqual({ text: "Publishing blocked", tone: "bad" });
    expect(readinessPill("APPROVED", r, { account: null, draftOnly: true, ready: false })).toBeNull(); // "Draft only" is said beside it
    expect(readinessPill("APPROVED", r, { account: "One", draftOnly: false, ready: true })?.text).toBe("Account to choose");
  });
  it("the preview says the server's words alone", async () => {
    const item = { id: "p1", title: "Oak", channel: "THREADS_POST", status: "APPROVED", studio: false, scheduledFor: null, plannedBoardName: null, connectionId: "one" };
    await preview({ item, accounts: [{ id: "two", displayName: "Two" }] }, { readiness: r });
    expect(screen.getByText(says.message)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Choose the account/);
  });
});
