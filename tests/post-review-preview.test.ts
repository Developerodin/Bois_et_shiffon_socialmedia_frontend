import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const job = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/components/workspace/use-job", () => ({
  JOB_INTERVALS: { publishing: [1000] },
  useJob: () => ({ data: job.data, failed: false, slow: false, reload: async () => {} }),
  fetchShared: async () => undefined,
}));

import { FeaturesProvider } from "@/components/shell/features";
import { PreviewSection, previewKind } from "@/components/workspace/post-review/preview-section";
import { pictureChips, previewPictures, slideNotes } from "@/components/workspace/post-review/review-state";
import { ReleasePanel, type Release } from "@/components/workspace/release-panel";
import { removePhotoEdit } from "@/components/workspace/release";
import type { ContentItem } from "@/components/workspace/content-panels";

const key = (n: number, ext = "jpg") => `w/b/${n}.${ext}`;
const release: Release = {
  latestVersion: 2, approvalValid: false, approveRefusal: null,
  requirements: { provider: "INSTAGRAM", needsImage: true, minImages: 2, maxImages: 10, needsVideo: false, needsBoard: false },
  accounts: [{ id: "c1", displayName: "@bois" }], decisions: [], attempts: [], productIssues: [], campaign: null,
};
const item = (keys: string[], urls: string[], over: Partial<ContentItem> = {}) =>
  ({
    id: "p1", title: "Oak", channel: "INSTAGRAM_CAROUSEL", status: "AWAITING_APPROVAL", scheduledFor: null, pillar: null, brief: null, opportunity: null, publishIssue: null, publishError: null,
    latest: { version: 2, packageHash: "h2", body: { hook: "", caption: "Oak", hashtags: [], slides: ["Measure the wall", "Pick the unit", "Extra tip"], script: [], pinTitle: "", altText: "A TV unit", photoKeys: keys }, photoUrls: urls },
    ...over,
  }) as unknown as ContentItem;
const preview = (i: ContentItem, perms = ["content.create"], editing = false) =>
  renderToStaticMarkup(createElement(PreviewSection, { base: "/b", item: i, release, perms, editing, onChanged: () => {}, onMediaReady: () => {} }));

describe("the preview's pictures", () => {
  it("pairs keys with their signed links in order, and trusts no pair when the lists differ", () => {
    expect(previewPictures([key(1), key(2)], ["u1", "u2"])).toEqual([{ key: key(1), url: "u1" }, { key: key(2), url: "u2" }]);
    expect(previewPictures([key(1), key(2)], ["u1"])).toEqual([{ key: key(1), url: null }, { key: key(2), url: null }]);
    expect(previewPictures(undefined, ["cover"])).toEqual([]);
  });
  it("pairs slide notes with pictures by position and lists the notes left over", () => {
    expect(slideNotes(["a", "b", "c"], 2)).toEqual({ paired: ["a", "b"], extra: [{ n: 3, text: "c" }] });
    expect(slideNotes(["a"], 2)).toEqual({ paired: ["a", null], extra: [] });
  });
  it("chips: the cover, a PNG on Instagram, one past the limit", () => {
    expect(pictureChips(key(1), 0, 2, "INSTAGRAM", 10)).toEqual(["Cover"]);
    expect(pictureChips(key(2, "png"), 1, 2, "INSTAGRAM", 10)).toEqual(["PNG: Instagram won't post it"]);
    expect(pictureChips(key(2, "png"), 1, 2, "META", 10)).toEqual([]);
    expect(pictureChips(key(11), 10, 11, "META", 10)).toEqual(["Over the 10-picture limit"]);
  });
  it("shows the first picture large, 1 / n, numbered thumbnails, the slide note and the alt text", () => {
    const html = preview(item([key(1), key(2)], ["https://s/1", "https://s/2"]));
    expect(html).toContain('id="preview-h"');
    expect(html).toContain("1 / 2");
    expect(html).toContain('src="https://s/1"');
    expect(html.match(/aria-label="Picture \d"/g)).toHaveLength(2);
    expect(html).toContain('aria-current="true" aria-label="Picture 1"');
    expect(html).toContain("Slide 1 note (not posted): </span>Measure the wall");
    expect(html).toContain("Slide notes without a picture");
    expect(html).toContain("Slide 3: </span>Extra tip");
    expect(html).toContain("Alt text (sent, one for every picture): A TV unit");
    expect(html).toContain("2 / 2 minimum");
    expect(html).not.toContain("couldn");
  });
  it("shows a placeholder per picture when the links don't line up, and says approval waits", () => {
    const html = preview(item([key(1), key(2)], ["https://s/1"]));
    expect(html).toContain("Picture 1 couldn");
    expect(html).not.toContain('src="https://s/1"');
    expect(html).toContain("Every picture has to show before this draft can be approved.");
  });
  it("a full Instagram post leads to the edit page for a second picture, for editors, where that page is on", () => {
    const more = "Add more on the edit page: it becomes a carousel.";
    const full = item([key(1)], ["https://s/1"], { channel: "INSTAGRAM_POST", changeTypes: ["INSTAGRAM_CAROUSEL", "INSTAGRAM_REEL"] });
    const on = (i: ContentItem, perms = ["content.create"], editing = false) =>
      renderToStaticMarkup(createElement(FeaturesProvider, { features: ["posteditor"] } as unknown as Parameters<typeof FeaturesProvider>[0], createElement(PreviewSection, { base: "/b", item: i, release, perms, editing, onChanged: () => {}, onMediaReady: () => {} })));
    expect(on(full)).toContain(more);
    expect(on(full)).toContain('href="/calendar/p1/edit"');
    expect(preview(full)).not.toContain(more);
    expect(on(full, ["content.approve"])).not.toContain(more);
    expect(on(full, ["content.create"], true)).not.toContain(more);
    expect(on({ ...full, changeTypes: undefined })).not.toContain(more);
    expect(on(item([key(1)], ["https://s/1"], { channel: "FACEBOOK_POST", changeTypes: [] }))).not.toContain(more);
  });
  it("offers the dashed + and Add pictures to editors while there is room; Remove only to editors", () => {
    const short = item([key(1)], ["https://s/1"]);
    expect(preview(short)).toContain('aria-label="Add pictures"');
    expect(preview(short)).toContain("this draft has 1 usable");
    expect(preview(short)).toContain("Remove picture 1");
    const viewer = preview(short, ["content.approve"]);
    expect(viewer).not.toContain('aria-label="Add pictures"');
    expect(viewer).not.toContain("Remove picture");
    expect(viewer).toContain("Someone who can edit the post can add pictures.");
    // Never on a scheduled post, and not while the editor is open.
    expect(preview(item([key(1)], ["https://s/1"], { status: "SCHEDULED" }))).not.toContain("Remove picture");
    const editing = preview(short, ["content.create"], true);
    expect(editing).not.toContain("Remove picture 1");
    expect(editing).toContain("Save or cancel your edit first");
    // Enough for the minimum but under the channel's most (owner, 2026-12-04): editors still add, worded as room.
    const enough = preview(item([key(1), key(2)], ["https://s/1", "https://s/2"]));
    expect(enough).toContain('aria-label="Add pictures"');
    expect(enough).toContain("Add more pictures: this draft has 2 of the 10 this channel posts.");
    // A viewer of a draft that isn't short sees no add form at all.
    expect(preview(item([key(1), key(2)], ["https://s/1", "https://s/2"]), ["content.approve"])).not.toContain("add pictures");
    // At the channel's most: no "+" and no form.
    const full = preview(item(Array.from({ length: 10 }, (_, n) => key(n + 1)), Array.from({ length: 10 }, (_, n) => `https://s/${n + 1}`)));
    expect(full).not.toContain('aria-label="Add pictures"');
    expect(full).not.toContain('id="add-pictures"');
    // A one-picture channel at one picture: full.
    expect(preview(item([key(1)], ["https://s/1"], { channel: "INSTAGRAM_POST" }))).not.toContain('id="add-pictures"');
    // Facebook with none: room for ten, though not short.
    expect(preview(item([], [], { channel: "FACEBOOK_POST" }))).toContain("Add more pictures: this draft has 0 of the 10 this channel posts.");
  });

  it("alt text: shown where the channel sends it, editable by editors, hidden where it isn't sent", () => {
    const car = preview(item([key(1), key(2)], ["https://s/1", "https://s/2"]));
    expect(car).toContain("Alt text (sent, one for every picture): A TV unit");
    expect(car).toContain("Edit alt text");
    const viewer = preview(item([key(1), key(2)], ["https://s/1", "https://s/2"]), ["content.approve"]);
    expect(viewer).toContain("Alt text (sent, one for every picture): A TV unit");
    expect(viewer).not.toContain("Edit alt text");
    // Not while the draft editor is open (its save would be stale).
    expect(preview(item([key(1), key(2)], ["https://s/1", "https://s/2"]), ["content.create"], true)).not.toContain("Edit alt text");
    // None yet: "Add alt text".
    const none = item([key(1)], ["https://s/1"], { channel: "INSTAGRAM_POST" });
    (none.latest!.body as { altText: string }).altText = "";
    expect(preview(none)).toContain("No alt text (sent when added).");
    expect(preview(none)).toContain("Add alt text");
    // Facebook sends none: no field.
    const fb = preview(item([key(1)], ["https://s/1"], { channel: "FACEBOOK_POST" }));
    expect(fb).not.toContain("alt text");
    expect(fb).not.toContain("Alt text");
  });
  it("says so when the draft has no pictures", () => {
    expect(preview(item([], []))).toContain("No pictures on this draft yet.");
  });
});

describe("which formats get which preview", () => {
  it("stories and Studio reels have none; reels and YouTube their video; the rest pictures", () => {
    expect(previewKind({ channel: "INSTAGRAM_STORY" })).toBe("none");
    expect(previewKind({ channel: "INSTAGRAM_REEL", studio: true })).toBe("none");
    expect(previewKind({ channel: "INSTAGRAM_REEL" })).toBe("video");
    expect(previewKind({ channel: "YOUTUBE_VIDEO" })).toBe("video");
    for (const c of ["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", "FACEBOOK_POST", "PINTEREST_PIN", "THREADS_POST"]) expect(previewKind({ channel: c })).toBe("pictures");
  });
});

describe("removing a picture", () => {
  it("sends the draft's pictures in order minus that one (by key), through the same edit as adding", () => {
    const body = { hook: "h", caption: "c", hashtags: [], slides: [], script: [], pinTitle: "", altText: "a", photoKeys: [key(1), key(2), key(3)] };
    expect(removePhotoEdit(2, body, key(2))).toEqual({ action: "edit", version: 2, body: { hook: "h", caption: "c", hashtags: [], slides: [], script: [], pinTitle: "", altText: "a", photoKeys: [key(1), key(3)] } });
  });
});

describe("the release panel in the drawer", () => {
  it("counts and sends the draft's own keys, not the signed previews (a preview that failed to sign isn't dropped)", () => {
    const html = panel({ ...release, approvalValid: true, requirements: { ...release.requirements, provider: "META", minImages: 0, maxImages: 1 } }, { status: "APPROVED", photos: [], draftBody: { hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: [key(1), key(2)] } });
    // Two keys on a one-picture channel: Publish is held, not sent with none.
    expect(html).toContain("Use at most 1 image.");
  });
  const panel = (data: Release, props: object = {}) => {
    job.data = data;
    return renderToStaticMarkup(createElement(ReleasePanel, {
      base: "/b", id: "p1", status: "AWAITING_APPROVAL", version: 2, packageHash: "h2", qualityBlocked: false, perms: ["content.create", "content.approve", "publish.execute"], onChanged: () => {},
      photos: [{ key: key(1), previewUrl: "https://s/1" }], draftBody: { hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: [key(1)] }, previewOwnsMedia: true, ...props,
    }));
  };
  it("keeps Approve off until every picture rendered, saying why", () => {
    const html = panel(release, { mediaReady: false });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Approve v2/);
    expect(html).toContain("Every picture has to show before you approve");
    expect(panel(release, { mediaReady: true })).not.toMatch(/<button[^>]*disabled=""[^>]*>.*Approve v2/);
  });
  it("shows a picture removal on the approval of the version it made, and in the history", () => {
    const html = panel({ ...release, photoRemovals: [{ by: "Asha", pictures: [2], from: 1, to: 2, at: "2026-12-04T05:00:00Z" }] });
    expect(html).toContain("Asha took picture 2 off (v1 → v2).");
    expect(html).toContain('id="history-h"');
  });
  it("posts every picture of the approved draft and refuses a PNG on Instagram instead of skipping it", () => {
    const html = panel({ ...release, approvalValid: true }, { status: "APPROVED", photos: [{ key: key(1), previewUrl: "https://s/1" }, { key: key(2, "png"), previewUrl: "https://s/2" }], draftBody: { hook: "", caption: "Oak", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: [key(1), key(2, "png")] } });
    expect(html).toContain('alt="Image 2"');
    expect(html).toContain("Instagram only takes JPEG: a picture on this draft is a PNG. Remove it in Preview");
  });
});
