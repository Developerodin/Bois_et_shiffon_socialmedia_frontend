import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));

import { ArrivedBanner, ReleasePanel } from "@/components/workspace/release-panel";
import { afterShow, arrivedSince, decideCall, heldFor, keepsVideo, pinFields, publishCalls } from "@/components/workspace/release";
import { readFileSync } from "node:fs";
import path from "node:path";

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
    // The form stays mounted (a typed note survives Cancel), hidden and inert.
    expect(hiddenPart(html)).toContain('id="approval-note"');
  });
  it("approved: no publish form or posted-by-hand while the editor is open", () => {
    expect(panel("APPROVED")).toContain("Publish now");
    expect(panel("APPROVED")).toContain("Posted it yourself?");
    const html = panel("APPROVED", true);
    expect(html).toContain("Finish or cancel your edit to approve.");
    // Mounted (the publish choices survive Cancel) but only inside the hidden, inert wrapper.
    expect(html.slice(0, html.indexOf('<div hidden="" inert="">'))).not.toContain("Publish now");
    expect(hiddenPart(html)).toContain("Publish now");
    expect(hiddenPart(html)).toContain("Posted it yourself?");
  });
});

/** The markup from the hidden, inert wrapper the panel puts its forms in while an editor is open. */
function hiddenPart(html: string) {
  const at = html.indexOf('<div hidden="" inert="">');
  expect(at).toBeGreaterThan(-1);
  return html.slice(at);
}

describe("the web's decide always carries the packageHash", () => {
  it("every verdict, approve anyway and send-backs included, names the pinned version and hash", () => {
    const pin = { version: 2, packageHash: "h2" };
    for (const verdict of ["APPROVED", "CHANGES_REQUESTED", "REJECTED"] as const) {
      expect(decideCall(pin, verdict, "n")).toMatchObject({ action: "decide", verdict, version: 2, packageHash: "h2" });
    }
    // Extra fields can't replace the pin.
    expect(decideCall(pin, "APPROVED", "why", { override: true, version: 3, packageHash: "x" })).toMatchObject({ override: true, version: 2, packageHash: "h2" });
  });
  it("approve-then-publish (the reel page's one press) sends it too", () => {
    expect(publishCalls(4, "AWAITING_APPROVAL", { connectionId: "c1" }, "h4", null)[0]).toEqual({ action: "decide", verdict: "APPROVED", noAutoPublish: true, seenScheduledFor: null, version: 4, packageHash: "h4" });
  });
  it("the release panel sends no decide except through decideCall or publishCalls", () => {
    const src = readFileSync(path.resolve(__dirname, "../components/workspace/release-panel.tsx"), "utf8");
    expect(src.match(/action: "decide"/g) ?? []).toEqual([]);
    expect(src).toContain("decideCall(pin,");
    expect(src).toContain("publishCalls(pin.version, status, body, pin.packageHash, data?.scheduledFor ?? null)");
    // Every approval the panel sends carries the date it showed (the server's token).
    expect(src).toContain('verdict === "APPROVED" ? { ...noAutoPublish, seenScheduledFor: data.scheduledFor ?? null }');
  });
  it("the reel page's Approve and Download send the date the page read (reelsApi.send's token)", () => {
    const src = readFileSync(path.resolve(__dirname, "../components/reels/review-step.tsx"), "utf8");
    const calls = src.match(/reelsApi\.send\([^)]*\)/g) ?? [];
    expect(calls).toHaveLength(2);
    for (const c of calls) expect(c).toMatch(/\.item\.scheduledFor\)$/);
  });
});

describe("approve-then-publish (the reel page) is held when a newer draft arrives", () => {
  it("holds a press on the pinned draft once another arrived, and lets the pinned one through", () => {
    expect(heldFor({ version: 4, packageHash: "h4" }, { version: 4, packageHash: "h4" })).toBeNull();
    expect(heldFor({ version: 4, packageHash: "h4" }, { version: 5, packageHash: "h5" })).toBe("v5 arrived while you were reviewing v4. Show it, then publish.");
  });
  it("the banner's live region is mounted, empty, before anything arrives, and says it when something does", () => {
    const quiet = renderToStaticMarkup(createElement(ArrivedBanner, { arrived: null, pinned: 4, onShow: () => {} }));
    expect(quiet).toContain('role="status"');
    expect(quiet).not.toContain("arrived while");
    expect(quiet).not.toContain("Show v");
    const loud = renderToStaticMarkup(createElement(ArrivedBanner, { arrived: 5, pinned: 4, onShow: () => {} }));
    expect(loud).toMatch(/role="status"[^>]*>v5 arrived while you were reviewing v4/);
  });
});

describe("Keep this video never carries over to another draft", () => {
  it("holds only for the draft it was ticked for", () => {
    const v2 = { version: 2, packageHash: "h2" };
    expect(keepsVideo(null, v2)).toBe(false);
    expect(keepsVideo(v2, v2)).toBe(true);
    // A newer draft, or the same number with another hash: the tick given for v2 doesn't count.
    expect(keepsVideo(v2, { version: 3, packageHash: "h3" })).toBe(false);
    expect(keepsVideo(v2, { version: 2, packageHash: "other" })).toBe(false);
  });
  it("the approve form stays mounted across versions, and Show vN clears the tick", () => {
    const src = readFileSync(path.resolve(__dirname, "../components/workspace/release-panel.tsx"), "utf8");
    // key={version} would remount the form on a new version, re-pinning it so the "vN arrived" banner never shows.
    expect(src).not.toMatch(/<ApproveForm key=/);
    expect(src).toMatch(/onShow=\{\(\) => \{\s*setPin\(\{ version, packageHash \}\);[^}]*afterShow\(issues, \{ note, startNote \}\);[^}]*setKeptFor\(shown\.keptFor\);/);
    expect(src).toContain("const keepVideo = keepsVideo(keptFor, pin);");
  });
});

describe("Show vN starts the newly shown draft afresh", () => {
  const issue = (message: string, refuses: boolean, overridable: boolean) => ({ message, refuses, overridable });
  it("disarms reject, clears the product choice and the video tick", () => {
    const s = afterShow([]);
    expect(s.confirmReject).toBe(false);
    expect(s.switchPick).toBeNull();
    expect(s.keptFor).toBeNull();
    expect(s.note).toBe("");
    expect(s.startNote).toBe("");
  });
  it("prefills the note from the new draft's issues only a rewrite fixes, and the unsaved check compares against it", () => {
    const s = afterShow([issue("Price is now 40", true, false), issue("Out of stock", true, true), issue("Offer ends soon", false, false), issue("Offer withdrawn", true, false)]);
    expect(s.startNote).toBe("Price is now 40\nOffer withdrawn");
    expect(s.note).toBe(s.startNote);
  });
  it("keeps a note the person typed, and prefills only an empty or untouched one", () => {
    const issues = [issue("Price is now 40", true, false)];
    expect(afterShow(issues, { note: "Check the colour", startNote: "" }).note).toBe("Check the colour");
    expect(afterShow(issues, { note: "Old price fixed?", startNote: "Price was 35" }).note).toBe("Old price fixed?");
    expect(afterShow(issues, { note: "Price was 35", startNote: "Price was 35" }).note).toBe("Price is now 40");
    expect(afterShow(issues, { note: "   ", startNote: "" }).note).toBe("Price is now 40");
    expect(afterShow(issues, { note: "Check the colour", startNote: "" }).startNote).toBe("Price is now 40");
  });
  it("wires every reset into Show vN", () => {
    const src = readFileSync(path.resolve(__dirname, "../components/workspace/release-panel.tsx"), "utf8");
    for (const set of ["setStartNote(shown.startNote)", "setNote(shown.note)", "setSwitchPick(shown.switchPick)", "setKeptFor(shown.keptFor)", "setConfirmReject(shown.confirmReject)"]) {
      expect(src).toMatch(new RegExp(`onShow=\\{\\(\\) => \\{\\s*setPin\\(\\{ version, packageHash \\}\\);[^]*?${set.replace(/[().]/g, "\\$&")};`));
    }
  });
});
