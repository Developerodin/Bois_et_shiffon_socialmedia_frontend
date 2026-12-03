import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));

import { ReleasePanel } from "@/components/workspace/release-panel";

/** The release panel of an approved carousel whose draft has one picture, as each kind of person sees it. */
job.data = {
  latestVersion: 1, approvalValid: true, approveRefusal: null,
  requirements: { provider: "INSTAGRAM", needsImage: true, minImages: 2, maxImages: 10, needsVideo: false, needsBoard: false },
  accounts: [{ id: "c1", displayName: "@bois" }], decisions: [], attempts: [], productIssues: [], campaign: null,
};
const draftBody = { hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: ["w/b/1.jpg"] };
const panel = (perms: string[]) =>
  renderToStaticMarkup(createElement(ReleasePanel, {
    base: "/api/v1/workspaces/w/brands/b", id: "p1", status: "APPROVED", version: 1, qualityBlocked: false, perms, onChanged: () => {},
    photos: [{ key: "w/b/1.jpg", previewUrl: "https://signed.example/1.jpg" }], draftBody,
  }));

describe("adding a short carousel's pictures in the release panel", () => {
  it("shows in the publish form, with Publish blocked and no links field", () => {
    const html = panel(["content.create", "content.approve", "publish.execute"]);
    expect(html).toContain("This carousel needs at least 2 pictures; the approved draft has 1 usable.");
    expect(html).toContain("Add pictures");
    expect(html).toContain("Saving them makes draft v2");
    expect(html).toContain("This carousel needs 1 more picture. Add them above as a new draft.");
    expect(html).not.toContain('id="pub-image"');
    expect(html).not.toContain("Upload JPG images");
    expect(html).not.toContain("Remove image 1");
  });
  it("shows to an editor who can't publish, under the approved post", () => {
    const html = panel(["content.create"]);
    expect(html).toContain("Approved. Someone who can publish will post it.");
    expect(html).toContain("the approved draft has 1 usable.");
    expect(html).toContain("Add pictures");
    expect(html).not.toContain("Publish now");
  });
  it("offers the add on a draft that names no pictures, and never a links field", () => {
    const html = renderToStaticMarkup(createElement(ReleasePanel, {
      base: "/api/v1/workspaces/w/brands/b", id: "p1", status: "APPROVED", version: 1, qualityBlocked: false, perms: ["content.create", "publish.execute"], onChanged: () => {},
      photos: [], draftBody: { ...draftBody, photoKeys: undefined },
    }));
    expect(html).toContain("the approved draft has 0 usable.");
    expect(html).not.toContain('id="pub-image"');
    expect(html).not.toContain("paste public https");
  });
  it("tells a publisher who can't edit that an editor adds them", () => {
    const html = panel(["publish.execute"]);
    expect(html).toContain("Someone who can edit the post can add pictures.");
    expect(html).not.toContain("Add pictures<");
  });
});
