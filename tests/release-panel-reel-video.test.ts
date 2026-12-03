import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));

import { ReleasePanel } from "@/components/workspace/release-panel";

/** A non-Studio reel's release panel: its video, chosen as a verified clip on the draft, never a link at publish time. */
const release = (over: object) => ({
  latestVersion: 2, approvalValid: false, approveRefusal: null,
  requirements: { provider: "INSTAGRAM", needsImage: false, minImages: 0, maxImages: 0, needsVideo: true, needsBoard: false, studio: false },
  accounts: [{ id: "c1", displayName: "@bois" }], decisions: [], attempts: [], productIssues: [], campaign: null,
  videoUrl: "https://signed.example/w/b/clip.mp4", hasVideo: true, videoCarried: false, ...over,
});
const draftBody = { hook: "", caption: "Oak", hashtags: [], slides: [], script: ["a", "b"], pinTitle: "", altText: "" };
/** The opening tag of the button whose label holds `label`. */
const buttonOf = (html: string, label: string) => html.split("<button").find((b) => b.split("</button>")[0].includes(label))?.split(">")[0] ?? "";
const ALL = ["content.create", "content.approve", "publish.execute"];
const panel = (over: object, status = "AWAITING_APPROVAL", extra: object = {}) => {
  job.data = release(over);
  return renderToStaticMarkup(createElement(ReleasePanel, { base: "/api/v1/workspaces/w/brands/b", id: "p1", status, version: 2, qualityBlocked: false, perms: ALL, onChanged: () => {}, draftBody, ...extra }));
};

describe("a non-Studio reel's video in the release panel", () => {
  it("a video carried over by a rewrite asks to keep it before Approve, or offers a new one", () => {
    const html = panel({ videoCarried: true });
    expect(html).toContain("The rewrite kept the earlier draft’s video");
    expect(html).toContain("Keep this video with the rewritten draft");
    expect(html).toContain("Choose a new video");
    expect(buttonOf(html, "Approve v2")).toContain('disabled=""');
    expect(html).toContain("Tick “Keep this video”, or choose a new video above.");
  });

  it("a video the person chose needs no such answer", () => {
    const html = panel({});
    expect(html).not.toContain("Keep this video");
    expect(buttonOf(html, "Approve v2")).not.toContain('disabled=""');
  });

  it("shows the upload's progress in a polite live region and Instagram's limits", () => {
    const html = panel({});
    expect(html).toMatch(/role="status" aria-live="polite"/);
    expect(html).toContain("MP4 or MOV, up to 300 MB, 3 seconds to 15 minutes, at most 1920 pixels wide");
  });

  it("waits while the draft editor is open, and says why", () => {
    const html = panel({}, "AWAITING_APPROVAL", { editing: true });
    expect(html).toContain("Save or cancel your edit to the draft first");
    expect(buttonOf(html, "Choose another video")).toMatch(/disabled="".*aria-describedby="reel-video-editing"/);
  });

  it("has no video link to paste when publishing", () => {
    const html = panel({}, "APPROVED", {});
    job.data = release({ approvalValid: true });
    const approved = renderToStaticMarkup(createElement(ReleasePanel, { base: "/b", id: "p1", status: "APPROVED", version: 2, qualityBlocked: false, perms: ALL, onChanged: () => {}, draftBody }));
    expect(html + approved).not.toContain("pub-video");
    expect(approved).toContain("Instagram gets the video on the approved draft.");
  });
});
