import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
}));

import { ReleasePanel } from "@/components/workspace/release-panel";

const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");

/**
 * While the drawer's alt text is open, Approve is hidden (owner decision) but the approve and publish forms stay
 * mounted, hidden and inert, so a typed approval note or the publish form's account, board and time survive the alt
 * text edit. Same position in the tree either way, so React keeps their state when the alt text closes.
 */
job.data = {
  latestVersion: 1, approvalValid: false, approveRefusal: null,
  requirements: { provider: "INSTAGRAM", needsImage: true, minImages: 1, maxImages: 10, needsVideo: false, needsBoard: false },
  accounts: [{ id: "c1", displayName: "@bois" }], decisions: [], attempts: [], productIssues: [], campaign: null,
};
const panel = (altEditing: boolean) =>
  renderToStaticMarkup(createElement(ReleasePanel, {
    base: "/api/v1/workspaces/w/brands/b", id: "p1", status: "AWAITING_APPROVAL", version: 1, qualityBlocked: false,
    perms: ["content.approve"], onChanged: () => {}, altEditing,
  }));

describe("Approve while the drawer's alt text is open", () => {
  it("shows the notice and keeps the approve form mounted but hidden and inert", () => {
    const html = panel(true);
    expect(html).toContain("Finish or cancel your alt text to approve.");
    const wrapper = html.match(/<div[^>]*data-alt-editing="true"[^>]*>/)?.[0] ?? "";
    expect(wrapper).toContain('hidden=""');
    expect(wrapper).toContain('inert=""');
    // The form is still in the tree (so a typed note survives), just hidden.
    expect(html.slice(html.indexOf(wrapper))).toContain("Approve");
    expect(html).toContain("<textarea");
  });
  it("closed: no notice, the same form shown, nothing hidden", () => {
    const html = panel(false);
    expect(html).not.toContain("Finish or cancel your alt text to approve.");
    expect(html).not.toContain("data-alt-editing");
    expect(html).not.toMatch(/<div[^>]*hidden=""[^>]*class="contents"/);
    expect(html).toContain('class="contents"');
    expect(html).toContain("<textarea");
  });
});

describe("Approve after this person's own save in the drawer (alt text, pictures)", () => {
  it("moves the pin to the version their save made on top of the pinned draft", async () => {
    const { ownSaveOnPin, arrivedSince } = await import("@/components/workspace/release");
    const pin = { version: 8, packageHash: "h8" };
    const latest = { version: 9, packageHash: "h9" };
    expect(arrivedSince(pin, latest)).toBe(9);
    expect(ownSaveOnPin(pin, latest, 8)).toBe(true);
  });
  it("keeps the safety rule for anyone else's version", async () => {
    const { ownSaveOnPin } = await import("@/components/workspace/release");
    const pin = { version: 8, packageHash: "h8" };
    expect(ownSaveOnPin(pin, { version: 9, packageHash: "h9" }, null)).toBe(false); // no own save
    expect(ownSaveOnPin(pin, { version: 10, packageHash: "h10" }, 8)).toBe(false); // someone saved again after it
    expect(ownSaveOnPin(pin, { version: 10, packageHash: "h10" }, 9)).toBe(false); // saved on a draft the form never pinned
  });
  it("the drawer passes its Preview saves to the approve form", () => {
    expect(src("components/workspace/content-panels.tsx")).toContain("onOwnSave={setOwnSave}");
    expect(src("components/workspace/content-panels.tsx")).toContain("ownSaveFrom={ownSave}");
    expect(src("components/workspace/post-review/preview-section.tsx")).toContain("act(altTextEdit(at, b, alt), at)");
    expect(src("components/workspace/release-panel.tsx")).toContain("if (ownSaveOnPin(pin, { version, packageHash }, ownSaveFrom)) setPin({ version, packageHash });");
  });
});
