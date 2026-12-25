// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: () => {}, replace: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC", viewer: "UTC", set: true, known: true, failed: false, retry: () => {} }) }));
vi.mock("@/components/library/library-picker", () => ({ LibraryPicker: () => null }));

import { clearToasts, currentToasts } from "@/components/ui/toast";
import type { ContentItem } from "@/components/workspace/content-panels";
import { NextStep } from "@/components/workspace/content-panels";
import { NewPostDialog } from "@/components/workspace/new-post-dialog";
import { AlsoOnChannel, MakeFacebookReel } from "@/components/workspace/post-editor/also-on-channel";
import { BriefSection } from "@/components/workspace/post-review/brief-section";
import { useFacebookReels } from "@/components/workspace/use-facebook-reels";
import { JOB_INTERVALS, useJob } from "@/components/workspace/use-job";
import { composeChoices, facebookReelWaits, WRITTEN } from "@/lib/new-post";

/** Making a Facebook Reel on the web: offered only where the server says facebookReels, and as today everywhere else. */
const LONG = "This clip is 2 min 10 s, Facebook takes up to 90 seconds.";
const COMING = /Facebook Reels are coming/;
const created = vi.fn();
const changed = vi.fn();
const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
let n = 0;
let base = "";
/** What was posted, in order. */
let sent: { url: string; body: Record<string, unknown> }[];
/** The post's own answer (GET), and addChannel's. */
let view: object;
let copy: () => Response | Promise<Response>;

beforeEach(() => {
  base = `/api/v1/workspaces/w${++n}/brands/b`; // useJob keeps each URL's last answer
  sent = [];
  view = { alsoOn: [], facebookReels: true };
  copy = () => json({ id: "fb1", repeated: false }, 201);
  created.mockClear();
  changed.mockClear();
  clearToasts();
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    if (init?.method !== "POST") return url.endsWith("/content") ? json({ items: [], facebookReels: true }) : json(view);
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    sent.push({ url: url.replace(base, ""), body });
    return body.action === "addChannel" ? copy() : json({ id: "ig1" }, 201);
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.queryByRole("button", { name }) as HTMLButtonElement | null;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

describe("New post's choices", () => {
  const channels = (filter?: string, on?: boolean) => composeChoices(filter, on).map((c) => c.channel);
  it("has a Facebook Reel only where the server says so", () => {
    for (const filter of [undefined, "facebook", "meta", "FACEBOOK_REEL"]) expect(channels(filter)).not.toContain("FACEBOOK_REEL");
    expect(channels("facebook", true)).toEqual([WRITTEN, "FACEBOOK_REEL"]);
    expect(channels("FACEBOOK_REEL", true)).toEqual(["FACEBOOK_REEL"]);
    expect(channels("FACEBOOK_POST", true)).toEqual([WRITTEN]);
    expect(channels("instagram", true)).toEqual(channels("instagram"));
    expect(channels(undefined, true)).toEqual(["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", WRITTEN, "INSTAGRAM_REEL", "FACEBOOK_REEL", "INSTAGRAM_STORY", "YOUTUBE_VIDEO"]);
  });
});

describe("useFacebookReels: the server's word", () => {
  it("is off until the server says so; asked for by itself only when needed, else taken from the page's own read of the list", async () => {
    const heard = renderHook(() => useFacebookReels(base));
    expect(heard.result.current).toBe(false);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    const asked = renderHook(() => useFacebookReels(base, true));
    await waitFor(() => expect(asked.result.current).toBe(true));
    // One small request, never the whole list; so the list's own word is still to come.
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toEqual([`${base}/content?only=features`]);
    expect(heard.result.current).toBe(false);
    renderHook(() => useJob(`${base}/content`, { pick: (d: object) => d, intervals: JOB_INTERVALS.always, done: () => true }));
    await waitFor(() => expect(heard.result.current).toBe(true));
  });
});

describe("New post", () => {
  const open = (filter: string, on = true) => render(<NewPostDialog base={base} canCreate open onOpenChange={changed} onCreated={created} filter={filter} reelsOn facebookReels={on} />);
  const both = (caption = "Oak") => {
    type(screen.getByLabelText("Caption"), caption);
    fireEvent.click(screen.getByRole("checkbox", { name: "Also for Facebook" }));
  };
  it("a Facebook Reel: Facebook's limits, no Reels studio, no Facebook tick; sent as its own channel", async () => {
    open("FACEBOOK_REEL");
    expect(screen.getByRole("heading", { name: "New Facebook Reel" })).toBeTruthy();
    expect(screen.getByText(/3 to 90 seconds, upright \(9:16\)/)).toBeTruthy();
    expect(screen.queryByText(/15 minutes/)).toBeNull();
    expect(screen.getByText("A Reel on a Facebook Page is public: anyone can see it.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Reels" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Also for Facebook" })).toBeNull();
    // More than Instagram's 5 hashtags is advice on Facebook.
    type(screen.getByLabelText("Caption"), "#a #b #c #d #e #f");
    fireEvent.click(button("Create post")!);
    await waitFor(() => expect(created).toHaveBeenCalledWith("ig1"));
    expect(sent).toEqual([{ url: "/content", body: { channel: "FACEBOOK_REEL", text: "#a #b #c #d #e #f", requestId: expect.any(String) } }]);
  });
  it("without the server's word, an Instagram Reel is only marked, with today's text", async () => {
    open("INSTAGRAM_REEL", false);
    expect(screen.getByText(COMING)).toBeTruthy();
    both();
    fireEvent.click(button("Create post")!);
    await waitFor(() => expect(created).toHaveBeenCalledWith("ig1"));
    expect(sent.map((s) => s.body)).toEqual([{ channel: "INSTAGRAM_REEL", text: "Oak", alsoFacebook: true, requestId: expect.any(String) }]);
    expect(currentToasts()).toEqual([]);
  });
  it("also for Facebook: the Instagram Reel, still marked, then its Facebook one", async () => {
    open("INSTAGRAM_REEL");
    expect(screen.queryByText(COMING)).toBeNull();
    both();
    fireEvent.click(button("Create 2 posts")!);
    await waitFor(() => expect(created).toHaveBeenCalledWith("ig1"));
    expect(sent).toEqual([
      { url: "/content", body: { channel: "INSTAGRAM_REEL", text: "Oak", alsoFacebook: true, requestId: expect.any(String) } },
      { url: "/content/ig1", body: { action: "addChannel", tick: "facebook" } },
    ]);
    expect(currentToasts()).toMatchObject([{ title: "Created 2 posts: Instagram and Facebook", detail: "Each has its own approval." }]);
  });
  it("under a product filter the product goes with the Instagram Reel, which its Facebook one is copied from", async () => {
    render(<NewPostDialog base={base} canCreate open onOpenChange={changed} onCreated={created} filter="INSTAGRAM_REEL" facebookReels product={{ id: "p1", title: "Oak table", imageUrl: null, sku: null }} />);
    both();
    fireEvent.click(button("Create 2 posts")!);
    await waitFor(() => expect(created).toHaveBeenCalledWith("ig1"));
    expect(sent.map((s) => s.body)).toEqual([
      { channel: "INSTAGRAM_REEL", text: "Oak", alsoFacebook: true, productId: "p1", requestId: expect.any(String) },
      { action: "addChannel", tick: "facebook" },
    ]);
  });
  it("a clip Facebook doesn't take: says so, and leads to the waiting Reel", async () => {
    copy = () => json({ id: "fb1", repeated: false, needsClip: LONG }, 201);
    open("INSTAGRAM_REEL");
    both();
    fireEvent.click(button("Create 2 posts")!);
    await waitFor(() => expect(created).toHaveBeenCalledWith("ig1"));
    expect(currentToasts()).toMatchObject([{ title: "Instagram Reel saved. The Facebook Reel is waiting: this clip is 2 min 10 s, Facebook takes up to 90 seconds.", href: "/calendar?post=fb1", tone: "warning" }]);
  });
  it("a failed second save keeps the window open and retries only Facebook", async () => {
    copy = () => json({ title: "No", status: 503, detail: "The server is busy." }, 503);
    open("INSTAGRAM_REEL");
    both();
    fireEvent.click(button("Create 2 posts")!);
    expect((await screen.findByRole("alert")).textContent).toContain("The server is busy.");
    expect(screen.getByText(/^Instagram Reel saved\./)).toBeTruthy();
    expect(created).not.toHaveBeenCalled();
    // What the Facebook Reel is copied from is saved: changes here would reach neither.
    expect((screen.getByLabelText("Caption") as HTMLTextAreaElement).matches(":disabled")).toBe(true);
    copy = () => json({ id: "fb1", repeated: true });
    fireEvent.click(button("Try again")!);
    await waitFor(() => expect(created).toHaveBeenCalledWith("ig1"));
    expect(sent.map((s) => s.url)).toEqual(["/content", "/content/ig1", "/content/ig1"]);
  });
  it("closed after a failed second save: the Instagram Reel stays marked, and the person is told where the button is", async () => {
    copy = () => json({ title: "No", status: 503, detail: "The server is busy." }, 503);
    open("INSTAGRAM_REEL");
    both();
    fireEvent.click(button("Create 2 posts")!);
    await screen.findByRole("alert");
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
    expect(changed).toHaveBeenCalledWith(false);
    expect(currentToasts()).toMatchObject([{ detail: expect.stringContaining("Make the Facebook Reel"), href: "/calendar?post=ig1", tone: "warning" }]);
    expect(sent.some((s) => "off" in s.body)).toBe(false);
  });
});

const reel = (over: object = {}) => ({ id: "p1", title: "Oak", channel: "INSTAGRAM_REEL", status: "AWAITING_APPROVAL", scheduledFor: null, brief: { alsoFacebook: true }, latest: { version: 4, body: { caption: "Oak.", hashtags: [], photoKeys: [] }, photoUrls: [] }, ...over }) as unknown as ContentItem;

describe("the button on an Instagram Reel", () => {
  const edit = (over: object = {}, waits = false) => render(<AlsoOnChannel url={`${base}/content/p1`} item={reel(over)} waits={waits} />);
  const make = () => screen.findByRole("button", { name: "Make the Facebook Reel" }) as Promise<HTMLButtonElement>;
  it("makes it from the saved draft, once, and leads to it", async () => {
    edit();
    const b = await make();
    expect(screen.queryByText(COMING)).toBeNull();
    fireEvent.click(b);
    fireEvent.click(b);
    expect((await screen.findByRole("link", { name: "Open it" })).getAttribute("href")).toBe("/calendar?post=fb1");
    expect(sent).toEqual([{ url: "/content/p1", body: { action: "addChannel", tick: "facebook", version: 4 } }]);
    expect(button("Make the Facebook Reel")).toBeNull();
    expect(button("Remove Facebook")).toBeNull();
    expect(screen.getByText(/Facebook Reel made\. It waits for approval\./)).toBeTruthy();
  });
  it("says why the new Reel waits for another clip", async () => {
    copy = () => json({ id: "fb1", repeated: false, needsClip: LONG }, 201);
    edit();
    fireEvent.click(await make());
    expect(await screen.findByText(/The Facebook Reel is waiting: this clip is 2 min 10 s/)).toBeTruthy();
  });
  it("a refusal is shown, and it can be tried again", async () => {
    copy = () => json({ title: "No", status: 409, detail: "This post has a newer draft. Reload it." }, 409);
    edit();
    fireEvent.click(await make());
    expect((await screen.findByRole("alert")).textContent).toBe("This post has a newer draft. Reload it.");
    expect((await make()).disabled).toBe(false);
  });
  it("waits for unsaved changes, and for a Reel the server would refuse to copy", async () => {
    edit({}, true);
    expect((await make()).disabled).toBe(true);
    cleanup();
    edit({ status: "REJECTED" });
    expect((await make()).disabled).toBe(true);
    expect(screen.getByText(/This post isn’t ready to copy/)).toBeTruthy();
  });
  it("waits while the person hasn't kept or replaced an earlier draft's video; approved, that is settled", async () => {
    const latest = { version: 4, body: { caption: "Oak.", hashtags: [], photoKeys: [], videoCarried: true }, photoUrls: [] };
    edit({ latest });
    expect((await make()).disabled).toBe(true);
    expect(screen.getByText("Approve this post first: its video is from an earlier draft.")).toBeTruthy();
    cleanup();
    edit({ latest, status: "APPROVED" });
    expect((await make()).disabled).toBe(false);
  });
  it("not marked: offered too, until it has its Facebook post", async () => {
    edit({ brief: {} });
    await make();
    expect(button("Remove Facebook")).toBeNull();
    cleanup();
    base = `${base}2`;
    view = { facebookReels: true, alsoOn: [{ id: "fb1", channel: "FACEBOOK_REEL", status: "AWAITING_APPROVAL", scheduledFor: null }] };
    edit({ brief: {} });
    expect(await screen.findByRole("link", { name: /Facebook Reel/ })).toBeTruthy();
    expect(button("Make the Facebook Reel")).toBeNull();
  });
  it("a Reel from the Reels studio, or without the server's word: as today", async () => {
    for (const [over, v] of [[{ studio: true }, view], [{}, { alsoOn: [] }]] as const) {
      base = `${base}x`;
      view = v;
      edit(over);
      await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r));
      expect(screen.getByText(COMING)).toBeTruthy();
      expect(button("Remove Facebook")).toBeTruthy();
      expect(button("Make the Facebook Reel")).toBeNull();
      cleanup();
    }
  });
  it("in the drawer: only on a marked Reel, a published one too, which has no edit page", async () => {
    const drawer = (over: object) => render(<MakeFacebookReel url={`${base}/content/p1`} item={reel(over)} marked onMade={changed} />);
    drawer({ status: "PUBLISHED" });
    fireEvent.click(button("Make the Facebook Reel")!);
    await screen.findByRole("link", { name: "Open it" });
    expect(changed).toHaveBeenCalled();
  });
});

describe("the brief's line", () => {
  it("today's text, unless the button stands in for it", () => {
    render(<BriefSection brief={{ alsoFacebook: true }} />);
    expect(screen.getByText(COMING)).toBeTruthy();
    cleanup();
    render(<BriefSection brief={{ alsoFacebook: true }} facebookReel={<p>Here</p>} />);
    expect(screen.queryByText(COMING)).toBeNull();
    expect(screen.getByText("Here")).toBeTruthy();
  });
});

describe("the waiting Facebook Reel", () => {
  const LABEL = "Draft: needs an upright (9:16) clip of 3 to 90 seconds";
  const step = (channel: string) => render(<NextStep base={base} item={reel({ channel, brief: { handReel: true }, latest: { version: 1, checkOptional: true, body: {} } })} noVideo perms={["content.create"]} onEdit={() => {}} />);
  it("says what clip it needs, beside the way to add one", () => {
    step("FACEBOOK_REEL");
    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(button("Add your video")).toBeTruthy();
  });
  it("an Instagram Reel: as today", () => {
    step("INSTAGRAM_REEL");
    expect(screen.getByText("Next: add your video. Then it can be approved.")).toBeTruthy();
  });
  it("the server's reason, as a sentence after ours", () => {
    expect(facebookReelWaits(LONG)).toBe("The Facebook Reel is waiting: this clip is 2 min 10 s, Facebook takes up to 90 seconds.");
    expect(facebookReelWaits("This reel has no video yet")).toBe("The Facebook Reel is waiting: this reel has no video yet.");
  });
});
