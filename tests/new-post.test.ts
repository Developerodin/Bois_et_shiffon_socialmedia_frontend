import { describe, expect, it } from "vitest";
import { COMPOSE_CHOICES, composeChoices, startTicks, WRITTEN } from "@/lib/new-post";
import { draftPhotos } from "@/components/workspace/content-panels";
import { CHANNEL_PROVIDER, postedByHand } from "@/lib/social-channels";
import { CHANNEL_IMAGES, channelForTick, NEW_POST_CHANNELS, POST_TICKS, writtenPostProblem } from "@/shared";

const channels = (filter?: string) => composeChoices(filter).map((c) => c.channel);
const kind = (channel: string) => COMPOSE_CHOICES.find((c) => c.channel === channel)?.kind;

describe("composeChoices: what New post offers on a channel's calendar", () => {
  it("a written channel: only the person's own words, with that channel ticked; another: only that one", () => {
    for (const [c, tick] of [["FACEBOOK_POST", "facebook"], ["PINTEREST_PIN", "pinterest"], ["THREADS_POST", "threads"], ["LINKEDIN_POST", "linkedin"], ["X_POST", "x"]] as const) {
      expect(channels(c)).toEqual([WRITTEN]);
      expect(startTicks(c)).toEqual([tick]);
    }
    expect([channels("INSTAGRAM_CAROUSEL"), startTicks("INSTAGRAM_CAROUSEL")]).toEqual([["INSTAGRAM_CAROUSEL"], []]);
  });
  it("Meta: the Instagram formats and own words, Facebook ticked; Instagram: its four formats and own words, Instagram ticked", () => {
    expect(channels("meta")).toEqual(["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", WRITTEN, "INSTAGRAM_REEL", "INSTAGRAM_STORY"]);
    expect(startTicks("meta")).toEqual(["facebook"]);
    expect(channels("instagram")).toEqual(["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", WRITTEN, "INSTAGRAM_REEL", "INSTAGRAM_STORY"]);
    expect(startTicks("instagram")).toEqual(["instagram"]);
  });
  it("no filter, or one it doesn't know, offers everything, starting on an Instagram post as before", () => {
    expect(channels()).toEqual(["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", WRITTEN, "INSTAGRAM_REEL", "INSTAGRAM_STORY", "YOUTUBE_VIDEO"]);
    expect(channels("NOPE")).toEqual(channels());
    expect([startTicks(), startTicks("NOPE")]).toEqual([[], []]);
  });
  it("a story hands off; with the ticks, everything the server makes is offered and nothing else", () => {
    expect([kind("INSTAGRAM_REEL"), kind("INSTAGRAM_STORY"), kind("YOUTUBE_VIDEO"), kind(WRITTEN)]).toEqual(["reel", "story", "youtube", "written"]);
    const makes = new Set([...COMPOSE_CHOICES.filter((c) => c.kind !== "story" && c.kind !== "written").map((c) => c.channel), ...POST_TICKS.map((t) => channelForTick(t, 1))]);
    expect([...makes].sort()).toEqual([...NEW_POST_CHANNELS].sort());
  });
  it("without the server's word LinkedIn and X are published by hand; the rest publish through a connection", () => {
    const made = POST_TICKS.map((t) => channelForTick(t, 1));
    expect(made.filter((c) => postedByHand(c))).toEqual(["LINKEDIN_POST", "X_POST"]);
    for (const c of made) expect(c in CHANNEL_PROVIDER).toBe(true);
  });
});

describe("the dialog's checks are the server's (shared/content-limits.ts)", () => {
  it("X stops at 5,000, not at 280; a pin needs its image; Facebook takes 10 images, X 4", () => {
    for (const n of [280, 281, 5000]) expect(writtenPostProblem("X_POST", { text: "a".repeat(n), photos: 0 })).toBeNull();
    expect(writtenPostProblem("X_POST", { text: "a".repeat(5001), photos: 0 })).toMatch(/5000/);
    expect(writtenPostProblem("PINTEREST_PIN", { text: "d", pinTitle: "t", photos: 0 })).toMatch(/image/);
    expect(CHANNEL_IMAGES.FACEBOOK_POST).toEqual([0, 10]);
    expect(writtenPostProblem("FACEBOOK_POST", { text: "d", photos: 11 })).toMatch(/10 images/);
    expect(writtenPostProblem("X_POST", { text: "d", photos: 5 })).toMatch(/4 images at most/);
  });
});

describe("draftPhotos: publishing starts with the draft's own pictures", () => {
  const latest = (photoKeys: string[] | undefined, photoUrls: string[] | undefined) => ({ latest: { version: 1, packageHash: "h1", body: { hook: "", caption: "c", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys }, photoUrls, byPerson: true, check: null, review: null } });
  it("pairs each key with its signed link", () => {
    expect(draftPhotos(latest(["w/b/a.jpg"], ["https://s/a"]))).toEqual([{ key: "w/b/a.jpg", previewUrl: "https://s/a" }]);
  });
  it("none when the pairs don't line up, or there are none", () => {
    expect(draftPhotos(latest(["w/b/a.jpg", "x/y/b.jpg"], ["https://s/a"]))).toEqual([]);
    expect(draftPhotos(latest(undefined, ["https://s/scene"]))).toEqual([]);
    expect(draftPhotos({ latest: null })).toEqual([]);
  });
});
