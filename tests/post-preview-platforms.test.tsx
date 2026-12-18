// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { foldText } from "@/components/workspace/post-preview/platform-bits";
import { textCount } from "@/components/workspace/post-preview/preview-page";
import { formatOf, isVertical, PREVIEWS } from "@/components/workspace/post-preview/registry";
import type { MockProps, PreviewView } from "@/components/workspace/post-preview/types";
import { X_FOLD } from "@/components/workspace/post-preview/x";
import { CHANNEL_SPEC, platformFields, publishContent, type PublishBody, type SpecChannel } from "@/shared";

afterEach(cleanup);

/** A view as the server builds it: the fields from the shared platformFields, the pictures and video signed. */
function viewOf(channel: SpecChannel, body: PublishBody): PreviewView {
  const c = publishContent({ channel, body, itemTitle: "Post title", websiteUrl: null });
  return {
    text: c.text,
    fields: platformFields(c),
    pictures: c.mediaKeys.map((key) => ({ key, url: `https://s.example/${key}` })),
    video: c.videoKey ? { url: `https://s.example/${c.videoKey}` } : null,
    frames: [],
    story: null,
    readiness: null,
    timeZone: "UTC",
  };
}
const item = (channel: string) => ({ id: "p1", title: "Oak", channel, status: "AWAITING_APPROVAL", studio: false, scheduledFor: null, plannedBoardName: null, connectionId: null });
function show(channel: SpecChannel, body: PublishBody, device: MockProps["device"] = "mobile") {
  const Mock = PREVIEWS[channel]!.mock;
  return render(<Mock view={viewOf(channel, body)} item={item(channel)} name="Oak & Co" device={device} failed={new Set()} onFailed={() => undefined} nonce={0} />);
}
const WORDS = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const YT = { title: "Oiling an oak table", privacy: "public", madeForKids: false, tags: [] };

describe("text folds", () => {
  it("keeps text that fits whole, else cuts at the last space in the last 40%", () => {
    expect(foldText("short", 10)).toBeNull();
    expect(foldText("x".repeat(10), 10)).toBeNull();
    expect(foldText("aaaa bbbb cccc", 12)).toBe("aaaa bbbb");
    // No space late enough: cut mid-word, never back to a tiny stub.
    expect(foldText("a " + "b".repeat(20), 10)).toBe("a " + "b".repeat(8));
  });

  it("never splits an emoji or an emoji sequence", () => {
    const smile = "\u{1F600}";
    const family = "\u{1F468}‍\u{1F469}‍\u{1F467}";
    // 279 letters then an emoji (2 UTF-16 units): it doesn't fit in 280, so it goes whole to the rest.
    expect(foldText("a".repeat(279) + smile + "b", 280)).toBe("a".repeat(279));
    expect(foldText("a".repeat(276) + family + "b", 280)).toBe("a".repeat(276));
    expect(foldText("a".repeat(270) + smile + "b".repeat(20), 280)).toBe("a".repeat(270) + smile + "b".repeat(8));
  });

  it("breaks at a line break too, and never folds to nothing", () => {
    expect(foldText("line one\nline two\nline three", 22)).toBe("line one\nline two");
    expect(foldText(" ".repeat(300) + "x", 280)).toBeNull();
  });

  it("X folds at 280, not at the most a draft takes", () => {
    expect(X_FOLD).toBe(280);
  });

  it("counts X's posted text against its 280; no count on the other channels", () => {
    expect(textCount("X_POST", "x".repeat(281))).toEqual({ n: 281, max: 280, over: false, note: "Over 280 characters needs X Premium." });
    expect(textCount("X_POST", "x".repeat(280))).toEqual({ n: 280, max: 280, over: false, note: null });
    expect(textCount("X_POST", "x".repeat(5001))).toEqual({ n: 5001, max: 5000, over: true, note: null });
    for (const channel of ["THREADS_POST", "LINKEDIN_POST", "INSTAGRAM_POST", "INSTAGRAM_STORY", "YOUTUBE_VIDEO"]) expect(textCount(channel, "hi"), channel).toBeNull();
  });
});

describe("the registry", () => {
  it("has a preview for every channel", () => {
    for (const channel of Object.keys(CHANNEL_SPEC) as SpecChannel[]) expect(PREVIEWS[channel], channel).toBeDefined();
  });

  it("a YouTube Short is vertical (mobile only), a video isn't", () => {
    const yt = PREVIEWS.YOUTUBE_VIDEO!;
    const short = viewOf("YOUTUBE_VIDEO", { caption: "x", videoKey: "w/b/v.mp4", youtube: { ...YT, short: true } });
    const video = viewOf("YOUTUBE_VIDEO", { caption: "x", videoKey: "w/b/v.mp4", youtube: { ...YT, short: false } });
    expect([isVertical(yt, short), formatOf(yt, short)]).toEqual([true, "Short"]);
    expect([isVertical(yt, video), formatOf(yt, video)]).toEqual([false, "Video"]);
    expect(isVertical(yt, null)).toBe(false);
    expect(isVertical(PREVIEWS.INSTAGRAM_REEL, null)).toBe(true);
    expect(isVertical(PREVIEWS.THREADS_POST, null)).toBe(false);
  });
});

describe("the platform mocks show what the publisher sends", () => {
  it.each(["THREADS_POST", "LINKEDIN_POST", "X_POST", "PINTEREST_PIN"] as const)("%s: several pictures, one at a time in order", (channel) => {
    show(channel, { caption: "Oak", hashtags: [], pinTitle: "Oak", photoKeys: ["w/b/1.jpg", "w/b/2.jpg"] });
    expect(screen.getByRole("article").textContent).toContain("1/2");
    fireEvent.click(screen.getByRole("button", { name: "Next picture" }));
    expect(screen.getByRole("article").textContent).toContain("2/2");
  });

  it("Threads: the whole text, its one picture", () => {
    const text = WORDS(80);
    show("THREADS_POST", { caption: text, hashtags: ["#oak"], photoKeys: ["w/b/1.jpg"] });
    expect(screen.getByRole("article", { name: "Threads post preview" }).textContent).toContain(`${text}`);
    expect(screen.getAllByRole("img", { name: /^Picture 1 of 1/ })).toHaveLength(1);
  });

  it("Facebook: every picture in order with its count; one picture has no arrows or count", () => {
    show("FACEBOOK_POST", { caption: "Oak", hashtags: [], photoKeys: ["w/b/1.jpg", "w/b/2.png"] });
    const post = screen.getByRole("article", { name: "Facebook post preview" });
    expect(post.textContent).toContain("1/2");
    fireEvent.click(screen.getByRole("button", { name: "Next picture" }));
    expect(post.textContent).toContain("2/2");
    expect(screen.getByRole("img", { name: "Picture 2 of 2" }).getAttribute("src")).toBe("https://s.example/w/b/2.png");
    cleanup();
    show("FACEBOOK_POST", { caption: "Oak", hashtags: [], photoKeys: ["w/b/1.jpg"] });
    expect(screen.getByRole("img", { name: "Picture 1 of 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next picture" })).toBeNull();
    expect(screen.getByRole("article").textContent).not.toContain("1/1");
  });

  it("Facebook from an older server, which names only the first picture: shows it", () => {
    const v = viewOf("FACEBOOK_POST", { caption: "Oak", hashtags: [], photoKeys: ["w/b/1.jpg"] });
    const Mock = PREVIEWS.FACEBOOK_POST.mock;
    render(<Mock view={{ ...v, fields: { ...v.fields, pictures: undefined } as never }} item={item("FACEBOOK_POST")} name="Oak & Co" device="mobile" failed={new Set()} onFailed={() => undefined} nonce={0} />);
    expect(screen.getByRole("img", { name: "Picture 1 of 1" })).toBeTruthy();
  });

  it("X: folds past 280 behind Show more, which opens the rest", () => {
    const text = WORDS(60);
    show("X_POST", { caption: text, hashtags: [], photoKeys: [] });
    const post = screen.getByRole("article", { name: "X post preview" });
    expect(post.textContent).not.toContain("word59");
    expect(post.textContent).toContain(foldText(text, 280)!);
    const more = screen.getByRole("button", { name: "Show more" });
    more.focus();
    fireEvent.click(more);
    expect(post.textContent).toContain("word59");
    // Focus stays in the text it opened, not lost to the page.
    expect(post.contains(document.activeElement)).toBe(true);
  });

  it("Threads: the picture carries the alt text the publisher sends", () => {
    show("THREADS_POST", { caption: "Oak", hashtags: [], altText: "An oiled oak table", photoKeys: ["w/b/1.jpg"] });
    expect(screen.getByRole("img", { name: "An oiled oak table" })).toBeTruthy();
  });

  it("an older server's fields (posted text only): the mocks show that text, not an empty post", () => {
    for (const channel of ["THREADS_POST", "X_POST", "LINKEDIN_POST", "YOUTUBE_VIDEO"] as const) {
      const Mock = PREVIEWS[channel].mock;
      const view = { ...viewOf(channel, { caption: "Oak, oiled by hand", hashtags: [] }), fields: { platform: "other" as const, text: "Oak, oiled by hand" } };
      render(<Mock view={view} item={item(channel)} name="Oak & Co" device="mobile" failed={new Set()} onFailed={() => undefined} nonce={0} />);
      expect(screen.getByRole("article").textContent, channel).toContain("Oak, oiled by hand");
      expect(screen.getByRole("article").textContent, channel).not.toContain("No text.");
      cleanup();
    }
  });

  it("X counts a link as 23 whatever letters it holds", () => {
    expect(textCount("X_POST", "https://shop.fr/oakoakoakoak")?.n).toBe(23);
  });

  it("LinkedIn: folds past about three lines behind …more; a text post has no picture", () => {
    show("LINKEDIN_POST", { caption: WORDS(40), hashtags: [], photoKeys: [] });
    const post = screen.getByRole("article", { name: "LinkedIn post preview" });
    expect(screen.getByRole("button", { name: "…more" })).toBeTruthy();
    expect(post.textContent).not.toContain("word39");
    expect(screen.queryByRole("img", { name: /^Picture/ })).toBeNull();
  });

  it("YouTube video: the title, the folded description, the video; desktop is a home grid tile", () => {
    show("YOUTUBE_VIDEO", { caption: WORDS(40), hashtags: [], videoKey: "w/b/v.mp4", youtube: { ...YT, short: false } });
    expect(screen.getByRole("heading", { name: "Oiling an oak table" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "…more" })).toBeTruthy();
    expect(screen.getByLabelText("The video this post uploads").getAttribute("src")).toBe("https://s.example/w/b/v.mp4#t=0.1");
    cleanup();
    show("YOUTUBE_VIDEO", { caption: "x", hashtags: [], videoKey: "w/b/v.mp4", youtube: { ...YT, short: false } }, "desktop");
    expect(screen.queryByRole("button", { name: "…more" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Oiling an oak table" })).toBeTruthy();
  });

  it("YouTube Short: vertical, its title over the video, no description", () => {
    show("YOUTUBE_VIDEO", { caption: "A long description", hashtags: [], videoKey: "w/b/v.mp4", youtube: { ...YT, short: true } }, "desktop");
    const post = screen.getByRole("article", { name: "YouTube Short preview" });
    expect(post.textContent).toContain("Oiling an oak table");
    expect(post.textContent).not.toContain("A long description");
  });

  it("YouTube with no video yet says so in place", () => {
    show("YOUTUBE_VIDEO", { caption: "x", hashtags: [], youtube: { ...YT, short: false } });
    expect(screen.getByRole("img", { name: "The video couldn't be played" }).textContent).toContain("This version has no video.");
  });
});
