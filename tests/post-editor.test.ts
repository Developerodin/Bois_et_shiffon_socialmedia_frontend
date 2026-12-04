import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/components/settings/api";
import { DraftEditor, pageSaveError } from "@/components/workspace/draft-editor";
import { ChannelPostPreview } from "@/components/workspace/post-review/draft-section";
import { editorRefusal, offersFullEditor, postDrawerHref, postEditorHref } from "@/components/workspace/post-editor/editor-access";
import type { ContentItem } from "@/components/workspace/content-panels";

const body = { hook: "Measure first", caption: "Oak table.", hashtags: ["oak"], slides: ["Slide A"], script: ["Beat 1"], pinTitle: "Oak pin", altText: "A table", pinLink: "https://shop.example/oak", photoKeys: [] };
const post = (channel: string, extra: Record<string, unknown> = {}) =>
  ({ id: "p1", title: "Oak", channel, status: "AWAITING_APPROVAL", scheduledFor: null, latest: { version: 2, packageHash: "h", body: { ...body, ...extra }, photoUrls: [] } }) as unknown as ContentItem;
const page = (item: ContentItem) =>
  renderToStaticMarkup(createElement(DraftEditor, { page: true, url: "/b/content/p1", item, onSaved: () => {}, onCancel: () => {}, preview: (posted) => createElement(ChannelPostPreview, { channel: item.channel, posted }) }));

describe("the full-page editor's form, per channel", () => {
  const CHANNELS: [string, string[], string[]][] = [
    ["INSTAGRAM_POST", ["Caption", "Hook", "alt text"], ["Slides", "Script", "Pin title", "Video title"]],
    ["INSTAGRAM_CAROUSEL", ["Caption", "Slides", "alt text"], ["Script", "Pin title"]],
    ["INSTAGRAM_REEL", ["Caption", "Script"], ["Slides", "Pin title"]],
    ["FACEBOOK_POST", ["Caption", "at most one picture"], ["Slides", "Pin title"]],
    ["PINTEREST_PIN", ["Pin title", "Description", "Leads to https://shop.example/oak"], ["Hook", "Slides"]],
    ["THREADS_POST", ["Caption"], ["Hook", "alt text", "Pin title"]],
    ["LINKEDIN_POST", ["Caption", "Posted by hand"], ["Pin title"]],
    ["X_POST", ["Caption", "Posted by hand", "/ 280 characters"], ["Pin title"]],
    ["YOUTUBE_VIDEO", ["Video title", "Who can watch it", "Description"], ["Hook", "Pin title"]],
  ];
  it.each(CHANNELS)("%s: its fields, the live preview and the sticky Save as the next version", (channel, has, hasNot) => {
    const html = page(post(channel, channel === "YOUTUBE_VIDEO" ? { youtube: { title: "Oak video", privacy: "public", tags: [] } } : {}));
    for (const t of has) expect(html).toContain(t);
    for (const t of hasNot) expect(html).not.toContain(t);
    expect(html).toContain("As it posts on");
    expect(html).toContain("Save as v3");
    expect(html).toContain("Saving makes v3: it needs the Quality check and a fresh approval.");
    expect(html).toMatch(/class="[^"]*sticky bottom-0/);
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

  it("the drawer's form is unchanged: no preview, no sticky row, no page note", () => {
    const html = renderToStaticMarkup(createElement(DraftEditor, { url: "/b", item: post("INSTAGRAM_POST"), onSaved: () => {}, onCancel: () => {} }));
    expect(html).not.toContain("As it posts on");
    expect(html).not.toContain("sticky bottom-0");
    expect(html).toContain("Saving makes v3. It goes back to the quality check");
  });
});

describe("saving from the full page", () => {
  it("a 409 says the typed text is kept; other errors read as the server words them", () => {
    expect(pageSaveError(new ApiError(409, "A newer version was saved."))).toBe("A newer version was saved. Your text is still here: copy what you need, then reload to start from the newer version.");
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
