// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC", viewer: "UTC", set: true, known: true, failed: false, retry: () => {} }) }));
vi.mock("@/components/library/library-picker", () => ({ LibraryPicker: () => null }));

import type { ContentItem } from "@/components/workspace/content-panels";
import { DraftEditor } from "@/components/workspace/draft-editor";
import { PreviewSection } from "@/components/workspace/post-review/preview-section";
import { approvalStop } from "@/components/workspace/release";
import { ReleasePanel, type Release } from "@/components/workspace/release-panel";

import { mediaText } from "@/components/workspace/post-preview/post-canvas";
import { approvalSummary } from "@/components/workspace/post-date-field";
import { publishBlockers, type PreviewResponse, type PreviewView } from "@/components/workspace/post-preview/types";

/** A Facebook Reel's video limits and approval: its own, whether or not the server says facebookReels. */
const LONG = "This clip is 2 min 10 s, Facebook takes up to 90 seconds.";
let n = 0;
let base = "";
let view: object;
beforeEach(() => {
  base = `/api/v1/workspaces/r${++n}/brands/b`; // useJob keeps each URL's last answer
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(view), { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const reel = (over: object = {}) => ({ id: "p1", title: "Oak", channel: "FACEBOOK_REEL", status: "AWAITING_APPROVAL", scheduledFor: null, brief: {}, changeTypes: ["FACEBOOK_POST"], latest: { version: 1, body: { hook: "", caption: "Oak.", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: [] }, photoUrls: [] }, ...over }) as unknown as ContentItem;

const release = (over: object = {}) => ({
  latestVersion: 1, approvalValid: false, approveRefusal: null, facebookReels: true,
  requirements: { provider: "META", needsImage: false, minImages: 0, maxImages: 0, needsVideo: true, needsBoard: false, studio: false },
  accounts: [{ id: "c1", displayName: "Oak Page" }], decisions: [], attempts: [], productIssues: [], campaign: null, scheduledFor: null,
  videoUrl: "https://s/clip.mp4", hasVideo: true, videoCarried: false, ...over,
}) as unknown as Release;

describe("approving and publishing", () => {
  const panel = (over: object, status: string) => {
    view = release(over);
    return render(<ReleasePanel base={base} id="p1" channel="FACEBOOK_REEL" status={status} version={1} qualityBlocked={false} perms={["content.create", "content.approve", "publish.execute"]} onChanged={() => {}} draftBody={{ hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" }} />);
  };
  it("the approver, who can't edit, plays the video", () => {
    render(<PreviewSection base={base} item={reel()} release={release()} perms={["content.approve"]} editing={false} onChanged={() => {}} onMediaReady={() => {}} />);
    expect(screen.getByLabelText("The video this post uploads").getAttribute("src")).toBe("https://s/clip.mp4");
  });
  it("a clip Facebook doesn't take stops Approve before the click, in the server's words", async () => {
    const readiness = { ready: false, blockers: [{ code: "videoUnfit", message: LONG, action: "chooseVideo" }] };
    expect(approvalStop(release({ readiness }) as never, "FACEBOOK_REEL", "Oak")).toBe(LONG);
    panel({ readiness }, "AWAITING_APPROVAL");
    expect((await screen.findByRole("button", { name: "Approve v1" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("shows Facebook's limits and never names Instagram, also where Reels were switched off again", async () => {
    panel({ approvalValid: true }, "APPROVED");
    const facebooks = async () => {
      expect(await screen.findByText(/3 to 90 seconds, upright \(9:16\)/)).toBeTruthy();
      expect(screen.getByText("The video is the one on the approved draft. To use another video, choose it above: that makes a new draft to approve.")).toBeTruthy();
      expect(document.body.textContent).not.toContain("Instagram");
    };
    await facebooks();
    cleanup();
    base = `${base}2`;
    panel({ approvalValid: true, facebookReels: undefined }, "APPROVED");
    await facebooks();
  });
});

describe("switched off again", () => {
  const off = { readiness: { ready: false, blockers: [{ code: "off", message: "Posting to Facebook Reels is switched off for this workspace.", action: null }] } };
  it("an approved Reel says so and offers no Publish or Schedule, only marking it as posted by hand", async () => {
    view = release({ approvalValid: true, facebookReels: undefined, scheduledFor: new Date(Date.now() + 86_400_000).toISOString(), ...off });
    render(<ReleasePanel base={base} id="p1" channel="FACEBOOK_REEL" status="APPROVED" version={1} qualityBlocked={false} perms={["content.approve", "publish.execute"]} onChanged={() => {}} />);
    expect(await screen.findByText(/Posting to Facebook Reels is switched off for this workspace\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Publish|Schedule/ })).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByTestId("planned-not-booked")).toBeNull();
    expect(screen.getByRole("button", { name: /by hand|posted/i })).toBeTruthy();
  });
});

describe("switched off again, before and beside the approval", () => {
  const readiness = { ready: false, blockers: [{ code: "off", message: "Posting to Facebook Reels is switched off for this workspace.", action: null }] };
  it("the approver is promised no date or place", () => {
    const d = { scheduledFor: "2026-12-30T09:00:00Z", goesOut: { channel: "Facebook", account: "Oak Page" } };
    expect(approvalSummary(2, { ...d, readiness })).toBe("You're approving v2. Posting to Facebook Reels is switched off for this workspace.");
    expect(approvalSummary(2, d)).toContain("on Facebook Oak Page");
  });
  it("the preview doesn't also say that the planned account is gone", () => {
    const d = { item: { channel: "FACEBOOK_REEL", status: "APPROVED", connectionId: "c1", plannedBoardName: null }, accounts: [], byHand: false, attempts: [] } as unknown as PreviewResponse;
    expect(publishBlockers(d, { readiness } as never).map((b) => b.code)).toEqual(["off"]);
  });
});

describe("a Facebook Reel without its video", () => {
  it("is counted as Instagram's is", () => {
    const text = (platform: string) => mediaText({ fields: { platform, format: "reel" }, video: null, frames: [], pictures: [] } as unknown as PreviewView);
    expect([text("facebook"), text("instagram")]).toEqual(["no video yet", "no video yet"]);
  });
});

describe("the edit page", () => {
  const edit = (facebookReels?: boolean) => {
    view = { facebookReels };
    return render(<DraftEditor page library={{ workspaceId: "w", brandId: "b" }} url={`${base}/content/p1`} item={reel()} onSaved={() => {}} onCancel={() => {}} preview={() => null} />);
  };
  it("asks for a clip by Facebook's limits, also where Reels were switched off again", async () => {
    edit(true);
    expect(await screen.findByText(/3 to 90 seconds, upright \(9:16\)/)).toBeTruthy();
    cleanup();
    base = `${base}2`;
    edit();
    expect(await screen.findByText(/3 to 90 seconds, upright \(9:16\)/)).toBeTruthy();
  });
});
