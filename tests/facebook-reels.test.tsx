// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/library/library-picker", () => ({ LibraryPicker: () => null }));
vi.mock("@/components/workflow/product-picker", () => ({ ProductPicker: () => null }));

import type { ContentItem } from "@/components/workspace/content-panels";
import { creativeFields, DraftEditor, type UnsavedDraft } from "@/components/workspace/draft-editor";
import { previewKind } from "@/components/workspace/post-review/preview-section";

/** Facebook Reels, release 1, on the edit page and in the review drawer. */
const item = (channel: string, body: object = {}, over: object = {}) =>
  ({ id: "p1", title: "Oak", channel, status: "AWAITING_APPROVAL", scheduledFor: null, changeTypes: [channel === "FACEBOOK_REEL" ? "FACEBOOK_POST" : "FACEBOOK_REEL"], latest: { version: 3, packageHash: "h", body: { hook: "", caption: "Oak table.", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: [], ...body }, photoUrls: [] }, ...over }) as unknown as ContentItem;
const seen: { draft?: UnsavedDraft } = {};
const saved = vi.fn();
let sent: Record<string, unknown>[];
const edit = (i: ContentItem) =>
  render(<DraftEditor page library={{ workspaceId: "w", brandId: "b" }} url="/api/v1/workspaces/w/brands/b/content/p1" item={i} onSaved={saved} onCancel={() => {}} preview={(_p, draft) => ((seen.draft = draft), null)} />);
const types = () => within(screen.getByRole("group", { name: "Type" }));
const save = () => fireEvent.submit(screen.getByRole("form", { name: "Edit draft" }));
const upload = async () => {
  fireEvent.click(screen.getByRole("checkbox", { name: /I have the rights/ }));
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "oak.mp4", { type: "video/mp4" })] } });
  await screen.findByText("oak.mp4");
};

beforeEach(() => {
  sent = [];
  saved.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    const json = (b: object) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    if (url.startsWith("https://storage.example")) return new Response(null, { status: 200 });
    if (url.endsWith("/reels/uploads")) return json({ uploadId: "up1", url: "https://storage.example/put", headers: {} });
    if (url.endsWith("/reels/uploads/up1")) return json({ status: "VERIFIED", key: "w/b/clip.mp4", previewUrl: "https://s/clip.mp4", short: true });
    if (init?.method !== "POST") return json({ videoUrl: "https://s/old.mp4", hasVideo: true });
    sent.push(JSON.parse(String(init?.body)));
    return json({});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a Facebook Reel's video", () => {
  it("is what the drawer's Preview shows; its script is a note", () => {
    expect(previewKind({ channel: "FACEBOOK_REEL", studio: false } as ContentItem)).toBe("video");
    expect(creativeFields("FACEBOOK_REEL")).toEqual(creativeFields("INSTAGRAM_REEL"));
  });
  it("is shown on the edit page, and replaced as a new version", async () => {
    edit(item("FACEBOOK_REEL", { videoKey: "w/b/old.mp4" }));
    expect((await screen.findByLabelText("Preview of The video on v3")).getAttribute("src")).toBe("https://s/old.mp4");
    fireEvent.click(screen.getByRole("button", { name: "Change video" }));
    await upload();
    expect(seen.draft!.body.videoKey).toBe("w/b/clip.mp4");
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent[0]).toMatchObject({ body: { videoKey: "w/b/clip.mp4" } });
    expect(sent[0]).not.toHaveProperty("channel");
  });
});
