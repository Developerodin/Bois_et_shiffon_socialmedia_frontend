// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/library/library-picker", () => ({ LibraryPicker: () => null }));
vi.mock("@/components/workflow/product-picker", () => ({ ProductPicker: () => null }));

import type { ContentItem } from "@/components/workspace/content-panels";
import { creativeFields, DraftEditor, type UnsavedDraft } from "@/components/workspace/draft-editor";
import { handMade, planRequest, startRows } from "@/lib/idea-plan";
import { postCardDetails } from "@/lib/post-card";
import { typeChangeText } from "@/lib/post-timeline";
import { previewKind } from "@/components/workspace/post-review/preview-section";
import type { IdeaPlanStart } from "@/shared";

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

describe("a Facebook post's type", () => {
  const labels = () => types().getAllByRole("radio").map((r) => [(r as HTMLInputElement).value, (r as HTMLInputElement).labels?.[0]?.textContent]);
  it("Post or Reel, on both; without the server's word there is no choice", () => {
    for (const channel of ["FACEBOOK_POST", "FACEBOOK_REEL"]) {
      edit(item(channel));
      expect(labels()).toEqual([["FACEBOOK_POST", "Post"], ["FACEBOOK_REEL", "Reel"]]);
      expect((types().getByRole("radio", { checked: true }) as HTMLInputElement).value).toBe(channel);
      cleanup();
    }
    edit(item("FACEBOOK_POST", {}, { changeTypes: [] }));
    expect(screen.queryByRole("group", { name: "Type" })).toBeNull();
  });
  it("to a Reel: asks for a video, and sends it with the type", async () => {
    edit(item("FACEBOOK_POST", { photoKeys: ["w/b/1.jpg", "w/b/2.jpg"] }));
    fireEvent.click(types().getByRole("radio", { name: "Reel" }));
    expect(screen.getByText(/It can’t be approved without one/)).toBeTruthy();
    expect(screen.getByText(/Your pictures aren’t posted with a reel/)).toBeTruthy();
    await upload();
    expect(seen.draft).toMatchObject({ channel: "FACEBOOK_REEL", body: { videoKey: "w/b/clip.mp4" } });
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent[0]).toMatchObject({ channel: "FACEBOOK_REEL", body: { videoKey: "w/b/clip.mp4" } });
  });
  it("back to a post: the video stays on the old version", async () => {
    edit(item("FACEBOOK_REEL", { videoKey: "w/b/old.mp4", script: ["One"] }));
    fireEvent.click(types().getByRole("radio", { name: "Post" }));
    expect(screen.getByText("The video and the script stay on v3.")).toBeTruthy();
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent[0]).toMatchObject({ channel: "FACEBOOK_POST", body: { script: [] } });
    expect(sent[0]!.body).not.toHaveProperty("videoKey");
  });
  it("the history names both; a calendar card of a plain post says no format, as before", () => {
    const change = (from: string, to: string) => typeChangeText({ by: "Asha", version: 4, from, to, at: "" });
    expect(change("FACEBOOK_POST", "FACEBOOK_REEL")).toBe("Asha changed it from a post to a reel (v4)");
    expect(change("FACEBOOK_REEL", "FACEBOOK_POST")).toBe("Asha changed it from a reel to a post (v4)");
    expect(postCardDetails(item("FACEBOOK_POST")).format).toBeNull();
  });
});

describe("Plan post", () => {
  it("a Facebook Reel is the person's to make: its row starts unticked, and is sent once ticked", () => {
    const channel = (c: string) => ({ channel: c, suggested: true, accounts: [{ connectionId: "fb", name: "Oak" }], next: "2026-12-28T09:00:00.000Z" });
    const rows = startRows({ idea: { id: "i", title: "Oak", angle: "" }, timeZone: "UTC", channels: [channel("FACEBOOK_POST"), channel("FACEBOOK_REEL")], posts: [] } as IdeaPlanStart, "UTC");
    expect(rows.map((r) => [r.channel, r.on])).toEqual([["FACEBOOK_POST", true], ["FACEBOOK_REEL", false]]);
    expect([handMade("FACEBOOK_REEL"), handMade("INSTAGRAM_REEL"), handMade("FACEBOOK_POST")]).toEqual([true, true, false]);
    expect(planRequest("r-12345678", rows.map((r) => ({ ...r, on: r.channel === "FACEBOOK_REEL" }))).posts).toEqual([{ channel: "FACEBOOK_REEL", connectionId: "fb", scheduledFor: "2026-12-28T09:00:00.000Z" }]);
  });
});
