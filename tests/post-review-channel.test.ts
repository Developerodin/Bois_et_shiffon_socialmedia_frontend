import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChannelPostPreview, DraftSection, PostedCount } from "@/components/workspace/post-review/draft-section";
import type { ContentItem } from "@/components/workspace/content-panels";

const item = { id: "p1", title: "Oak", channel: "INSTAGRAM_CAROUSEL", status: "AWAITING_APPROVAL", latest: { version: 2, packageHash: "h", body: { hook: "Measure first", caption: "Oak table.", hashtags: ["#oak"], slides: ["Slide A"], script: [], pinTitle: "", altText: "" }, photoUrls: [] } } as unknown as ContentItem;
const draft = (posted?: { text: string }) => renderToStaticMarkup(createElement(DraftSection, { base: "/b", item, editing: false, canEdit: true, onEdit: () => {}, onCancel: () => {}, onSaved: () => {}, posted }));

describe("the channel preview", () => {
  it("shows the server's posted text with the channel's count, and the creative notes apart, not posted", () => {
    const html = draft({ text: "Oak table.\n\n#oak" });
    expect(html).toContain("As it posts on");
    expect(html).toContain("Oak table.\n\n#oak");
    expect(html).toContain("16 / 2200 characters");
    const notes = html.indexOf("Creative notes (not posted)");
    expect(notes).toBeGreaterThan(html.indexOf("16 / 2200"));
    expect(html.indexOf("Measure first")).toBeGreaterThan(notes);
    expect(html.indexOf("Slide A")).toBeGreaterThan(notes);
  });
  it("falls back to the draft's fields before the post view arrives", () => {
    const html = draft();
    expect(html).not.toContain("As it posts on");
    expect(html).toContain("Oak table.");
  });
  it("a Pin: title, description and link; over a limit is marked", () => {
    const html = renderToStaticMarkup(createElement(ChannelPostPreview, { channel: "PINTEREST_PIN", posted: { text: "d", title: "Oak", link: "https://shop.example/oak" } }));
    expect(html).toContain(">Oak<");
    expect(html).toContain("Leads to https://shop.example/oak");
    expect(html).toContain("1 / 500 characters");
    expect(html).not.toContain("Title:");
    // Not cut by the server any more (scheduling refuses past the limits): a long title and text read as over.
    const long = renderToStaticMarkup(createElement(ChannelPostPreview, { channel: "PINTEREST_PIN", posted: { text: "d".repeat(501), title: "t".repeat(101), link: null } }));
    expect(long).toMatch(/text-destructive[^>]*>Title: 101 \/ 100 characters/);
    expect(long).toMatch(/text-destructive[^>]*>501 \/ 500 characters/);
  });
  it("X: past 280 is a note about X Premium, only past 5,000 is over", () => {
    const x = (n: number) => renderToStaticMarkup(createElement(ChannelPostPreview, { channel: "X_POST", posted: { text: "x".repeat(n) } }));
    expect(x(280)).toContain("280 / 280 characters");
    expect(x(280)).not.toContain("X Premium");
    for (const n of [281, 5000]) {
      expect(x(n)).toContain(`${n} / 280 characters`);
      expect(x(n)).toContain("Over 280 characters needs X Premium.");
      expect(x(n)).not.toContain("text-destructive");
    }
    // The editor's live preview: the count without the note, which is under the field there.
    const quiet = renderToStaticMarkup(createElement(PostedCount, { channel: "X_POST", text: "x".repeat(281), note: false }));
    expect(quiet).toContain("281 / 280 characters");
    expect(quiet).not.toMatch(/X Premium|text-destructive/);
    expect(x(5001)).toMatch(/text-destructive[^>]*>5001 \/ 5000 characters/);
    expect(x(5001)).not.toContain("X Premium");
  });
  it("LinkedIn through a connected Page isn't said to be by hand", () => {
    expect(renderToStaticMarkup(createElement(ChannelPostPreview, { channel: "LINKEDIN_POST", posted: { text: "hi" }, byHand: false }))).not.toContain("Posted by hand");
  });
  it("LinkedIn and X say they are posted by hand; Facebook says what it takes", () => {
    expect(renderToStaticMarkup(createElement(ChannelPostPreview, { channel: "LINKEDIN_POST", posted: { text: "hi" } }))).toContain("Posted by hand");
    expect(renderToStaticMarkup(createElement(ChannelPostPreview, { channel: "FACEBOOK_POST", posted: { text: "hi" } }))).toContain("up to 10 pictures");
  });
});
