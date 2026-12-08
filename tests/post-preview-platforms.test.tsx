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

  it("X folds at its own 280-character limit", () => {
    expect(X_FOLD).toBe(CHANNEL_SPEC.X_POST.text.max);
  });

  it("counts the posted text against the channel's limit; none for stories or YouTube's bytes", () => {
    expect(textCount("X_POST", "x".repeat(281))).toEqual({ n: 281, max: 280, over: true });
    expect(textCount("THREADS_POST", "x".repeat(500))).toEqual({ n: 500, max: 500, over: false });
    expect(textCount("LINKEDIN_POST", "hi")).toEqual({ n: 2, max: 3000, over: false });
    expect(textCount("INSTAGRAM_STORY", "hi")).toBeNull();
    expect(textCount("YOUTUBE_VIDEO", "hi")).toBeNull();
  });
});

describe("the registry", () => {
  it("has a preview for every channel; LinkedIn and X say they are posted by hand", () => {
    for (const channel of Object.keys(CHANNEL_SPEC) as SpecChannel[]) {
      expect(PREVIEWS[channel], channel).toBeDefined();
      expect(!!PREVIEWS[channel]!.byHand, channel).toBe(CHANNEL_SPEC[channel].provider === null);
    }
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
  it("Threads: the whole text, its one picture", () => {
    const text = WORDS(80);
    show("THREADS_POST", { caption: text, hashtags: ["#oak"], photoKeys: ["w/b/1.jpg", "w/b/2.jpg"] });
    expect(screen.getByRole("article", { name: "Threads post preview" }).textContent).toContain(`${text}`);
    expect(screen.getAllByRole("img", { name: /^Picture 1 of 1/ })).toHaveLength(1);
  });

  it("X: folds past 280 behind Show more, which opens the rest", () => {
    const text = WORDS(60);
    show("X_POST", { caption: text, hashtags: [], photoKeys: [] });
    const post = screen.getByRole("article", { name: "X post preview" });
    expect(post.textContent).not.toContain("word59");
    expect(post.textContent).toContain(foldText(text, 280)!);
    fireEvent.click(screen.getByRole("button", { name: /Show more/ }));
    expect(post.textContent).toContain("word59");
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
