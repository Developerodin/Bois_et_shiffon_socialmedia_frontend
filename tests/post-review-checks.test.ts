import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChecksSection } from "@/components/workspace/post-review/checks-section";
import { readinessPill, type ReleaseSummary } from "@/components/workspace/post-review/review-state";
import type { ContentItem } from "@/components/workspace/content-panels";

const item = (over: Partial<ContentItem> = {}) =>
  ({
    id: "p1", title: "Oak", channel: "INSTAGRAM_CAROUSEL", status: "APPROVED", scheduledFor: null, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null,
    latest: { version: 2, packageHash: "h", body: { hook: "", caption: "", hashtags: [], slides: [], script: [], pinTitle: "", altText: "" }, check: { overall: "PASS", results: [{ check: "Tone", status: "pass", note: "Fine" }] }, photoUrls: [] },
    ...over,
  }) as unknown as ContentItem;
const blocked: ReleaseSummary = {
  latestVersion: 2, approvalValid: true, decisions: [{ verdict: "APPROVED", version: 2, by: "Asha", at: "2026-12-03T10:00:00Z", current: true }],
  readiness: { ready: false, blockers: [{ code: "addPicture", message: "A carousel needs at least 2 images", action: "addPicture" }] },
};
const html = (release: ReleaseSummary | undefined, canEdit = true, canSeeConnections = true) => renderToStaticMarkup(createElement(ChecksSection, { base: "/api/v1/workspaces/w/brands/b", item: item(), release, canEdit, canApprove: true, canSeeConnections, onEdit: () => {}, onChanged: () => {} }));

describe("the drawer's checks", () => {
  it("keeps quality, approval and publishing readiness apart: quality passed, approved, publishing blocked", () => {
    const out = html(blocked);
    expect(out).toContain("Content quality");
    expect(out).toContain("Passed");
    expect(out).toContain("Approved v2");
    expect(out).toContain("by Asha");
    expect(out).toContain("Publishing readiness");
    expect(out).toContain("A carousel needs at least 2 images");
    expect(out).toContain("Add picture");
    // The readiness problem isn't a quality failure.
    expect(out).not.toContain("Needs fixes");
  });
  it("offers no picture action to someone who can't edit", () => {
    expect(html(blocked, false)).not.toContain("Add picture");
  });
  it("says ready when nothing stops it, and leaves readiness out for an older server", () => {
    expect(html({ ...blocked, readiness: { ready: true, blockers: [] } })).toContain("Ready to publish");
    expect(html({ ...blocked, readiness: undefined })).not.toContain("Publishing readiness");
  });
  it("links a missing connection to Connections, not an error", () => {
    const out = html({ ...blocked, readiness: { ready: false, blockers: [{ code: "connect", message: "Connect an account for Instagram to publish this post.", action: "connect" }] } });
    expect(out).toContain('href="/settings?tab=connections"');
  });
  it("without CONNECTIONS_READ: no link to a tab Settings won't show, but who can fix it (review L9)", () => {
    const out = html({ ...blocked, readiness: { ready: false, blockers: [{ code: "connect", message: "Connect an account for Instagram to publish this post.", action: "connect" }] } }, true, false);
    expect(out).not.toContain("Open Connections");
    expect(out).not.toContain("tab=connections");
    expect(out).toContain("Someone who manages connections needs to connect it.");
  });
  it("the drawer passes CONNECTIONS_READ, as Settings gates the tab", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("components/workspace/content-panels.tsx", "utf8")).toContain("canSeeConnections={CONNECTIONS_READ.some((k) => perms.includes(k))}");
  });
});

describe("the publishing pill", () => {
  it("says blocked only for reasons other than approval, ready when ready, and nothing once booked", () => {
    expect(readinessPill("APPROVED", blocked.readiness)?.text).toBe("Publishing blocked");
    expect(readinessPill("AWAITING_APPROVAL", { ready: false, blockers: [{ code: "approval", message: "x", action: "approve" }] })).toBeNull();
    expect(readinessPill("APPROVED", { ready: true, blockers: [] })?.text).toBe("Ready to publish");
    expect(readinessPill("SCHEDULED", { ready: false, blockers: [{ code: "scheduled", message: "x", action: null }] })).toBeNull();
    expect(readinessPill("APPROVED", undefined)).toBeNull();
    // LinkedIn and X are posted by hand: not a fault.
    expect(readinessPill("APPROVED", { ready: false, blockers: [{ code: "manual", message: "x", action: null }] })).toEqual({ text: "Post by hand", tone: "muted" });
  });
});
