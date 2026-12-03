import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));

import { ArrivedBanner, ReleasePanel } from "@/components/workspace/release-panel";
import { arrivedSince, pinFields } from "@/components/workspace/release";

/** Approve pinned to the draft shown when the form opened, the "vN arrived" banner, and nothing to sign off while editing. */
job.data = {
  latestVersion: 2, approvalValid: true, approveRefusal: null,
  requirements: { provider: "META", needsImage: true, minImages: 1, maxImages: 10, needsVideo: false, needsBoard: false },
  accounts: [{ id: "c1", displayName: "Page" }], decisions: [], attempts: [], productIssues: [], campaign: null,
};
const draftBody = { hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: ["w/b/1.jpg"] };
const ALL = ["content.create", "content.approve", "publish.execute"];
const panel = (status: string, editing?: boolean) =>
  renderToStaticMarkup(createElement(ReleasePanel, {
    base: "/api/v1/workspaces/w/brands/b", id: "p1", status, version: 2, packageHash: "h2", editing, qualityBlocked: false, perms: ALL, onChanged: () => {},
    photos: [{ key: "w/b/1.jpg", previewUrl: "https://signed.example/1.jpg" }], draftBody,
  }));

describe("the approval pin", () => {
  it("holds while the shown draft is the latest", () => {
    expect(arrivedSince({ version: 2, packageHash: "h2" }, { version: 2, packageHash: "h2" })).toBeNull();
    // An older server lists no hash: the version alone pins it.
    expect(arrivedSince({ version: 2 }, { version: 2 })).toBeNull();
    expect(arrivedSince({ version: 2, packageHash: null }, { version: 2, packageHash: "h2" })).toBeNull();
  });
  it("names the version that arrived while the form stayed open, and keeps the old hash to send", () => {
    const pin = { version: 2, packageHash: "h2" };
    expect(arrivedSince(pin, { version: 3, packageHash: "h3" })).toBe(3);
    expect(arrivedSince(pin, { version: 2, packageHash: "other" })).toBe(2);
    // decide goes out for the pinned draft, never the newer one (the server refuses it: approval.stale).
    expect(pinFields(pin)).toEqual({ version: 2, packageHash: "h2" });
    expect(pinFields({ version: 2, packageHash: null })).toEqual({ version: 2 });
  });
  it("the banner says what arrived and offers to show it", () => {
    const html = renderToStaticMarkup(createElement(ArrivedBanner, { arrived: 3, pinned: 2, onShow: () => {} }));
    expect(html).toContain("v3 arrived while you were reviewing");
    expect(html).toContain("Show v3");
    expect(html).toContain('role="status"');
  });
});

describe("nothing to approve while editing", () => {
  it("awaiting approval: Approve v2 shows, then is gone while the editor is open", () => {
    expect(panel("AWAITING_APPROVAL")).toContain("Approve v2");
    const html = panel("AWAITING_APPROVAL", true);
    expect(html).toContain("Finish or cancel your edit to approve.");
    expect(html).not.toContain("Approve v2");
    expect(html).not.toContain("Request changes");
    expect(html).not.toContain('id="approval-note"');
  });
  it("approved: no publish form or posted-by-hand while the editor is open", () => {
    expect(panel("APPROVED")).toContain("Publish now");
    expect(panel("APPROVED")).toContain("Posted it yourself?");
    const html = panel("APPROVED", true);
    expect(html).toContain("Finish or cancel your edit to approve.");
    expect(html).not.toContain("Publish now");
    expect(html).not.toContain("Posted it yourself?");
  });
});
