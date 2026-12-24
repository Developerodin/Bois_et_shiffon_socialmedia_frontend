// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { isStory } from "@/components/performance/posts-tab";
import { formatOf, isVertical, PREVIEWS } from "@/components/workspace/post-preview/registry";
import type { PreviewView } from "@/components/workspace/post-preview/types";
import { PLAN_CHANNELS, preselectedChannels } from "@/lib/agent-workflow";
import { channelById } from "@/lib/analytics-channels";
import { channelFamily, contextLabel } from "@/lib/assistant-context";
import { calendarHref, channelOptions, filterFromSearch, filterItems, type CalendarItem } from "@/lib/calendar-filter";
import { startRows } from "@/lib/idea-plan";
import { COMPOSE_CHOICES, composeChoices, startTicks } from "@/lib/new-post";
import { FORMAT, postCardDetails } from "@/lib/post-card";
import { CHANNEL_ICON, channelLabel, channelText } from "@/lib/post-labels";
import { CHANNEL_PROVIDER, channelName, providersOf } from "@/lib/social-channels";
import { friendlyLine } from "@/lib/workflow-events";
import { CHANNEL_SPEC, IDEA_PLAN_CHANNELS, platformFields, publishContent, type IdeaPlanStart, type PostInsightDto, type SpecChannel } from "@/shared";

afterEach(cleanup);

/** Facebook Reels and stories display wherever a post does, Facebook's filter covers them, and only a Reel, where the server says so, can be made. */
const NEW = ["FACEBOOK_REEL", "FACEBOOK_STORY"] as const;

describe("both names display", () => {
  it.each([["FACEBOOK_REEL", "Facebook Reel", "Reel"], ["FACEBOOK_STORY", "Facebook story", "Story"]] as const)("%s", (channel, label, format) => {
    expect([channelLabel(channel), channelText({ channel })]).toEqual([label, label]);
    expect(CHANNEL_ICON[channel]).toBe(CHANNEL_ICON.FACEBOOK_POST);
    expect(CHANNEL_PROVIDER[channel]).toBe("META");
    expect(channelFamily(channel)).toBe("facebook");
    expect(FORMAT[channel]).toBe(format);
    expect(PREVIEWS[channel]).toMatchObject({ platform: "Facebook" });
    expect([formatOf(PREVIEWS[channel], null), isVertical(PREVIEWS[channel], null)]).toEqual([format, true]);
  });
  it("every channel's connection is the one the spec names", () => {
    for (const c of Object.keys(CHANNEL_SPEC) as SpecChannel[]) expect(CHANNEL_PROVIDER[c], c).toBe(CHANNEL_SPEC[c].provider);
  });
  it("a Reel's card names its format and its Page, as a Facebook post's names its Page", () => {
    const conns = [{ id: "c1", provider: "META", displayName: "Oak Page", status: "ACTIVE" }] as never;
    const card = (channel: string) => postCardDetails({ channel, latest: null }, conns);
    expect(card("FACEBOOK_REEL")).toMatchObject({ format: "Reel", page: "Oak Page" });
    expect(card("FACEBOOK_POST")).toMatchObject({ format: null, page: "Oak Page" });
  });
  it("the workflow's feed writes them as things", () => {
    expect(friendlyLine("Planned facebook reel for 2026-12-03: Oak")).toContain("for Facebook Reel");
  });
  it("a Facebook story counts as a story in the Posts tab, a Reel as a post", () => {
    expect(NEW.map((channel) => isStory({ channel } as PostInsightDto))).toEqual([false, true]);
  });
});

describe("the previews", () => {
  const show = (channel: SpecChannel, over: Partial<PreviewView> = {}) => {
    const c = publishContent({ channel, body: { caption: "Oak table.", hashtags: [], videoKey: "w/b/1.mp4" }, itemTitle: "t", websiteUrl: null });
    const view = { text: c.text, fields: platformFields(c), pictures: [], video: c.videoKey ? { url: "https://s.example/1.mp4" } : null, frames: [], story: null, readiness: null, timeZone: "UTC", ...over } as PreviewView;
    const Mock = PREVIEWS[channel].mock;
    return render(<Mock view={view} item={{ id: "p1", title: "Oak", channel, status: "APPROVED", studio: false, scheduledFor: null, plannedBoardName: null, connectionId: null }} name="Oak & Co" device="mobile" failed={new Set()} onFailed={() => undefined} nonce={0} />);
  };
  it("a Facebook Reel shows its video and text, under Facebook's name", () => {
    const { container } = show("FACEBOOK_REEL");
    expect(screen.getByRole("article", { name: "Facebook Reel preview" })).toBeTruthy();
    expect(container.querySelector("video")).toBeTruthy();
    expect(screen.getByText("Oak table.")).toBeTruthy();
  });
  it("a Facebook story shows its frames, under Facebook's name", () => {
    show("FACEBOOK_STORY", { frames: [{ n: 1, url: "https://s.example/f1.jpg", kind: "photo", headline: "Oak" }] });
    expect(screen.getByRole("article", { name: "Facebook Story preview" })).toBeTruthy();
    expect(screen.getAllByAltText("Frame 1: Oak").length).toBeGreaterThan(0);
  });
  it("Instagram's keep their name", () => {
    show("INSTAGRAM_REEL");
    show("INSTAGRAM_STORY");
    expect(screen.getByRole("article", { name: "Instagram Reel preview" })).toBeTruthy();
    expect(screen.getByRole("article", { name: "Instagram Story preview" })).toBeTruthy();
  });
});

describe("Facebook's filter", () => {
  const post = (id: string, channel: string, brief?: object) => ({ id, channel, status: "APPROVED", scheduledFor: null, publishIssue: null, latest: null, brief }) as CalendarItem;
  const posts = [post("p", "FACEBOOK_POST"), post("r", "FACEBOOK_REEL"), post("s", "FACEBOOK_STORY"), post("ig", "INSTAGRAM_REEL"), post("both", "INSTAGRAM_REEL", { alsoFacebook: true }), post("x", "X_POST")];
  const ids = (channel: string) => filterItems(posts, { channel }, null, new Date()).map((i) => i.id);
  it("the group shows all three, and a Reel meant for Facebook too; Meta shows them with Instagram's", () => {
    expect(ids("facebook")).toEqual(["p", "r", "s", "both"]);
    expect(ids("meta")).toEqual(["p", "r", "s", "ig", "both"]);
  });
  it("old links to one format still work", () => {
    expect(filterFromSearch(new URLSearchParams("cf_channel=FACEBOOK_POST"))).toEqual({ channel: "FACEBOOK_POST" });
    expect(ids("FACEBOOK_POST")).toEqual(["p", "both"]);
    expect(ids("FACEBOOK_REEL")).toEqual(["r"]);
  });
  it("is a filter value with a name, an icon, a connection and starters", () => {
    expect(filterFromSearch(new URLSearchParams("cf_channel=facebook"))).toEqual({ channel: "facebook" });
    expect([channelLabel("facebook"), channelName("facebook"), contextLabel("calendar", "facebook")]).toEqual(["Facebook: all formats", "Facebook", "Facebook calendar"]);
    expect(CHANNEL_ICON.facebook).toBe(CHANNEL_ICON.FACEBOOK_POST);
    expect(providersOf("facebook")).toEqual(["META"]);
    expect(channelFamily("facebook")).toBe("facebook");
    expect(channelOptions(["FACEBOOK_REEL"])).toEqual(["meta", "facebook", "FACEBOOK_REEL"]);
  });
  it("Analytics and Plan with agents use it", () => {
    expect(channelById("facebook")!.calendar).toBe(calendarHref({ channel: "facebook" }));
    expect(PLAN_CHANNELS.find((c) => c.key === "facebook")).toMatchObject({ filter: "facebook", channels: ["FACEBOOK_POST"] });
    for (const f of ["facebook", "FACEBOOK_POST"]) expect(preselectedChannels(f)).toEqual(["facebook"]);
  });
  it("the pill is the group, and an old link's own pill is told apart from it", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "components/workspace/content-panels.tsx"), "utf8");
    expect(src).toContain('PILL_LABEL[ch] ?? (ch === "FACEBOOK_POST" ? "Facebook posts" : channelLabel(ch))');
    expect(src).toMatch(/PILL_CHANNELS = \["instagram", "facebook", "PINTEREST_PIN"/);
  });
});

describe("a Reel is offered only where the server says so, a story never", () => {
  it("New post, with and without Facebook's filter, and Plan post", () => {
    const offered = (on?: boolean) => [undefined, "facebook", "FACEBOOK_REEL"].flatMap((f) => composeChoices(f, on)).map((c) => c.channel);
    for (const c of NEW) expect(offered()).not.toContain(c);
    expect(offered(true)).toContain("FACEBOOK_REEL");
    for (const list of [offered(true), COMPOSE_CHOICES.map((c) => c.channel), IDEA_PLAN_CHANNELS as readonly string[]]) expect(list).not.toContain("FACEBOOK_STORY");
    // Plan post shows the channels of the server's answer, which leaves a Reel out where they are off.
    const start = (...channels: string[]) => ({ idea: { id: "i", title: "Oak", angle: "" }, timeZone: "UTC", channels: channels.map((channel) => ({ channel, suggested: true, accounts: [], next: null })), posts: [] }) as unknown as IdeaPlanStart;
    expect(startRows(start("FACEBOOK_POST"), "UTC").map((r) => r.channel)).toEqual(["FACEBOOK_POST"]);
    expect(startRows(start("FACEBOOK_POST", "FACEBOOK_REEL"), "UTC").map((r) => r.channel)).toEqual(["FACEBOOK_POST", "FACEBOOK_REEL"]);
    expect(startTicks("facebook")).toEqual(["facebook"]);
    expect(composeChoices("facebook")).toEqual(composeChoices("FACEBOOK_POST"));
  });
});
