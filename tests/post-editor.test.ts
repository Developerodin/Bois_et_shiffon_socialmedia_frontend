import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/components/settings/api";
import { DraftEditor, linkedProducts, slideLines, pageSaveError, POST_PRODUCTS_MAX } from "@/components/workspace/draft-editor";
import { ChannelPostPreview } from "@/components/workspace/post-review/draft-section";
import { moveItem, picturesProblem, slidesAfter } from "@/components/workspace/post-editor/media-manager";
import { editorRefusal, offersFullEditor, postDrawerHref, postEditorHref } from "@/components/workspace/post-editor/editor-access";
import type { ContentItem } from "@/components/workspace/content-panels";

const body = { hook: "Measure first", caption: "Oak table.", hashtags: ["oak"], slides: ["Slide A"], script: ["Beat 1"], pinTitle: "Oak pin", altText: "A table", pinLink: "https://shop.example/oak", photoKeys: [] };
const post = (channel: string, extra: Record<string, unknown> = {}) =>
  ({ id: "p1", title: "Oak", channel, status: "AWAITING_APPROVAL", scheduledFor: null, latest: { version: 2, packageHash: "h", body: { ...body, ...extra }, photoUrls: [] } }) as unknown as ContentItem;
const page = (item: ContentItem) =>
  renderToStaticMarkup(createElement(DraftEditor, { page: true, library: { workspaceId: "w", brandId: "b" }, url: "/b/content/p1", item, onSaved: () => {}, onCancel: () => {}, preview: (posted) => createElement(ChannelPostPreview, { channel: item.channel, posted }) }));

describe("the full-page editor's form, per channel", () => {
  const CHANNELS: [string, string[], string[]][] = [
    ["INSTAGRAM_POST", ["Caption", "Hook", "alt text"], ["Slides", "Script", "Pin title", "Video title"]],
    ["INSTAGRAM_CAROUSEL", ["Caption", "Slides", "alt text"], ["Script", "Pin title"]],
    ["INSTAGRAM_REEL", ["Caption", "Script"], ["Slides", "Pin title", "Add from library"]],
    ["FACEBOOK_POST", ["Caption", "up to 10 pictures", "(0 of 10)"], ["Slides", "Pin title", "alt text"]],
    ["PINTEREST_PIN", ["Pin title", "Description", "Leads to https://shop.example/oak"], ["Hook", "Slides"]],
    ["THREADS_POST", ["Caption", "alt text"], ["Hook", "Pin title"]],
    ["LINKEDIN_POST", ["Caption", "Posted by hand"], ["Pin title", "alt text"]],
    ["X_POST", ["Caption", "Posted by hand", "/ 280 characters"], ["Pin title"]],
    ["YOUTUBE_VIDEO", ["Video title", "Who can watch it", "Description"], ["Hook", "Pin title", "Add from library"]],
  ];
  it.each(CHANNELS)("%s: its fields, the live preview and the sticky Save as the next version", (channel, has, hasNot) => {
    const html = page(post(channel, channel === "YOUTUBE_VIDEO" ? { youtube: { title: "Oak video", privacy: "public", tags: [] } } : {}));
    for (const t of has) expect(html).toContain(t);
    for (const t of hasNot) expect(html).not.toContain(t);
    expect(html).toContain("As it posts on");
    expect(html).toContain("Save as v3");
    expect(html).toContain("Saving makes v3: it needs a fresh approval.");
    expect(html).toMatch(/class="[^"]*sticky -bottom-4/);
    // Nothing to approve here.
    expect(html).not.toMatch(/>Approve</);
  });

  it("the preview counts what the counter counts: the caption and the hashtags with one # each", () => {
    const html = page(post("INSTAGRAM_POST", { hashtags: ["oak", "#wood"] }));
    // "Oak table." (10) + 2 + "#oak #wood" (10) = 22, in the field's counter and the preview alike.
    expect(html).toContain("22/2200");
    expect(html).toContain("22 / 2200 characters");
    expect(html).toContain("Oak table.\n\n#oak #wood");
  });

  it("X past 280 shows the X Premium note by the field, in no error colour; past 5,000 it is an error", () => {
    const html = (n: number) => page(post("X_POST", { caption: "x".repeat(n), hashtags: [] }));
    expect(html(280)).not.toContain("X Premium");
    expect(html(281)).toMatch(/text-muted-foreground">281\/280</);
    expect(html(281)).toMatch(/id="ed-premium"[^>]*>Over 280 characters needs X Premium\./);
    // Linked to the field while it shows, and a live region that is there before it does.
    expect(html(281)).toMatch(/<textarea[^>]*id="ed-caption"[^>]*aria-describedby="ed-premium"|<textarea[^>]*aria-describedby="ed-premium"[^>]*id="ed-caption"/);
    expect(html(280)).not.toContain('aria-describedby="ed-premium"');
    expect(html(280)).toMatch(/<p id="ed-premium" aria-live="polite"[^>]*><\/p>/);
    expect(html(5001)).toMatch(/text-destructive">5001\/5000</);
    expect(html(5001)).not.toContain("X Premium");
  });

  it("the drawer's form is unchanged: no preview, no sticky row, no page note", () => {
    const html = renderToStaticMarkup(createElement(DraftEditor, { url: "/b", item: post("INSTAGRAM_POST"), onSaved: () => {}, onCancel: () => {} }));
    expect(html).not.toContain("As it posts on");
    expect(html).not.toContain("sticky");
    expect(html).toContain("Saving makes v3, which needs a fresh approval");
  });
});

describe("saving from the full page", () => {
  it("a 409 says the typed text is kept; other errors read as the server words them", () => {
    expect(pageSaveError(new ApiError(409, "A newer version was saved."))).toBe("A newer version was saved. Your text is still here.");
    expect(pageSaveError(new ApiError(400, "Write a caption."))).toBe("Write a caption.");
  });
});

describe("who and what the full page edits", () => {
  const can = ["brand.read", "content.create"];
  it("follows the drawer's rule: the role, stories, Reels-made reels and locked posts are refused", () => {
    expect(editorRefusal({ channel: "INSTAGRAM_POST", status: "AWAITING_APPROVAL" }, can)).toBeNull();
    expect(editorRefusal({ channel: "INSTAGRAM_POST", status: "AWAITING_APPROVAL" }, ["brand.read", "content.approve"])).toBe("permission");
    expect(editorRefusal({ channel: "INSTAGRAM_STORY", status: "DRAFT_REVIEW" }, can)).toBe("story");
    expect(editorRefusal({ channel: "INSTAGRAM_REEL", status: "DRAFT_REVIEW", studio: true }, can)).toBe("studio");
    for (const status of ["SCHEDULED", "PUBLISHED", "REVIEWED"]) expect(editorRefusal({ channel: "INSTAGRAM_POST", status }, can)).toBe("locked");
    expect(editorRefusal({ channel: "INSTAGRAM_POST", status: "CANCELLED" }, can)).toBe("locked");
    expect(offersFullEditor({ channel: "INSTAGRAM_POST", status: "CANCELLED" }, can, true)).toBe(false);
    for (const status of ["PLANNED", "AWAITING_APPROVAL", "APPROVED", "REJECTED", "BLOCKED"]) expect(editorRefusal({ channel: "INSTAGRAM_POST", status }, can)).toBeNull();
  });
  it("the drawer offers it only with the flag on and an editable post", () => {
    const item = { channel: "FACEBOOK_POST", status: "APPROVED" };
    expect(offersFullEditor(item, can, true)).toBe(true);
    expect(offersFullEditor(item, can, false)).toBe(false);
    expect(offersFullEditor(undefined, can, true)).toBe(false);
    expect(offersFullEditor({ ...item, status: "SCHEDULED" }, can, true)).toBe(false);
  });
  it("links there and back", () => {
    expect(postEditorHref("a b")).toBe("/calendar/a%20b/edit");
    expect(postDrawerHref("p1")).toBe("/calendar?post=p1");
  });
});

describe("the full page's pictures (MediaManager)", () => {
  const withPics = (channel: string, photoKeys: string[]) => page(post(channel, { photoKeys, slides: ["Note A", "Note B", "Note C"] }));
  it("lists the pictures in posting order, the first as the cover, with earlier, later and remove for each", () => {
    const html = withPics("INSTAGRAM_CAROUSEL", ["a.jpg", "b.jpg", "c.jpg"]);
    expect(html).toContain("Pictures <span");
    expect(html).toContain("(3 of 10, at least 2)");
    expect(html).toContain(">Cover<");
    expect(html).toContain('aria-label="Move picture 2 earlier"');
    expect(html).toContain('aria-label="Remove picture 3"');
    expect(html).toMatch(/disabled=""[^>]*aria-label="Move picture 1 earlier"/);
    expect(html).toContain("Add from library");
  });
  it("a full one-picture channel says to remove before adding; a short carousel says it needs more", () => {
    expect(withPics("INSTAGRAM_POST", ["a.jpg"])).toContain("Remove a picture to add another");
    expect(withPics("INSTAGRAM_CAROUSEL", ["a.jpg"])).toContain("A carousel needs at least 2 pictures before it can be scheduled.");
  });
  it("checks the spec's limits before sending, as the server does", () => {
    expect(picturesProblem("INSTAGRAM_POST", ["a.jpg", "b.jpg"], ["a.jpg"])).toMatch(/posts 1 picture at most/);
    // Taking pictures off an over-full draft still saves; so does reordering.
    expect(picturesProblem("INSTAGRAM_POST", ["a.jpg", "b.jpg"], ["a.jpg", "b.jpg", "c.jpg"])).toBeNull();
    expect(picturesProblem("INSTAGRAM_CAROUSEL", ["b.jpg", "a.jpg"], ["a.jpg", "b.jpg"])).toBeNull();
    expect(picturesProblem("INSTAGRAM_CAROUSEL", ["a.jpg", "n.png"], ["a.jpg"])).toMatch(/JPEG/);
    expect(picturesProblem("FACEBOOK_POST", ["n.png", "a.jpg"], [])).toBeNull();
    expect(picturesProblem("FACEBOOK_POST", Array.from({ length: 11 }, (_, n) => `${n}.jpg`), [])).toMatch(/posts 10 pictures at most/);
    expect(picturesProblem("INSTAGRAM_REEL", ["a.jpg", "b.jpg"], [])).toBeNull();
  });
  it("moves and removes, taking a carousel's slide note with its picture", () => {
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(slidesAfter(["A", "B", "C"], { kind: "move", from: 0, to: 1 })).toEqual(["B", "A", "C"]);
    expect(slidesAfter(["A", "B", "C"], { kind: "remove", at: 1 })).toEqual(["A", "C"]);
    // A picture past the last note moves without touching the notes.
    expect(slidesAfter(["A"], { kind: "move", from: 2, to: 1 })).toEqual(["A"]);
    expect(slidesAfter(["A"], { kind: "add" })).toEqual(["A"]);
  });
});

describe("the full page's products", () => {
  it("shows the catalogue picker with the post's linked products as chips, up to 10", () => {
    const html = page({ ...post("FACEBOOK_POST"), productIds: ["p1", "p2"], products: [{ id: "p1", name: "Oak table" }, { id: "p2", name: "Oak chair" }] } as unknown as ContentItem);
    expect(html).toContain("Products <span");
    expect(html).toContain("Oak table");
    expect(html).toContain("Oak chair");
    expect(html).toContain("2/10 chosen");
    expect(POST_PRODUCTS_MAX).toBe(10);
  });
  it("names linked products from the list, by id when an older server sent no names", () => {
    expect(linkedProducts({ productIds: ["a", "b"], products: [{ id: "a", name: "Oak" }] }).map((p) => p.title)).toEqual(["Oak", "Linked product"]);
    expect(linkedProducts({ products: [{ id: "a", name: "Oak" }] }).map((p) => p.id)).toEqual(["a"]);
    expect(linkedProducts({})).toEqual([]);
  });
  it("the drawer's form has no product picker", () => {
    const html = renderToStaticMarkup(createElement(DraftEditor, { url: "/b", item: post("FACEBOOK_POST"), onSaved: () => {}, onCancel: () => {} }));
    expect(html).not.toContain("chosen");
  });
});

describe("review fixes", () => {
  it("a carousel's notes keep a blank one between others (a caption-only save doesn't shift Tip 2 onto picture 2)", () => {
    expect(slideLines("Cover\n\nTip 2", "INSTAGRAM_CAROUSEL")).toEqual(["Cover", "", "Tip 2"]);
    expect(slideLines(" Cover \n\nTip 2\n \n", "INSTAGRAM_CAROUSEL")).toEqual(["Cover", "", "Tip 2"]);
    expect(slideLines("Cover\n\nTip 2", "INSTAGRAM_POST")).toEqual(["Cover", "Tip 2"]);
  });
  it("starts products from the latest draft's own list, as the server compares", () => {
    expect(linkedProducts({ productIds: ["a", "b"], latest: { body: { productIds: ["b"] } } }).map((p) => p.id)).toEqual(["b"]);
    expect(linkedProducts({ productIds: ["a"], latest: { body: {} } }).map((p) => p.id)).toEqual(["a"]);
  });
});
