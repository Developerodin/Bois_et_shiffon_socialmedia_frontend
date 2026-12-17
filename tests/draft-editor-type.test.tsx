// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const photo = vi.hoisted(() => ({ next: "" }));
// The library: choosing hands over the next picture.
vi.mock("@/components/library/library-picker", () => ({
  LibraryPicker: ({ open, onUse }: { open: boolean; onUse: (p: object) => void }) => (open ? <button type="button" onClick={() => onUse({ key: photo.next, url: `https://s/${photo.next}`, title: "Oak" })}>Use it</button> : null),
}));
vi.mock("@/components/workflow/product-picker", () => ({ ProductPicker: () => null }));

import { getUnsaved } from "@/components/context/unsaved";
import { DraftEditor, type UnsavedDraft } from "@/components/workspace/draft-editor";
import type { ContentItem } from "@/components/workspace/content-panels";

/** Post, Carousel or Reel on the full-page editor: the form follows the chosen type, and nothing is saved until Save. */
const OTHERS: Record<string, string[]> = { INSTAGRAM_POST: ["INSTAGRAM_CAROUSEL", "INSTAGRAM_REEL"], INSTAGRAM_CAROUSEL: ["INSTAGRAM_POST", "INSTAGRAM_REEL"], INSTAGRAM_REEL: ["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL"] };
const keys = (n: number) => Array.from({ length: n }, (_, i) => `w/b/p${i + 1}.jpg`);
const item = (channel: string, body: object = {}, over: object = {}) =>
  ({ id: "p1", title: "Oak", channel, status: "AWAITING_APPROVAL", scheduledFor: null, changeTypes: OTHERS[channel] ?? [], latest: { version: 3, packageHash: "h", body: { hook: "", caption: "Oak table.", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: keys(1), ...body }, photoUrls: [] }, ...over }) as unknown as ContentItem;
const seen: { draft?: UnsavedDraft } = {};
const saved = vi.fn();
let sent: Record<string, unknown>[];
// The saved reel's video link, as the post view signs it.
const stored: { url: string | null } = { url: "https://s/old.mp4" };
const edit = (i: ContentItem, page = true) =>
  render(<DraftEditor page={page} {...(page ? { library: { workspaceId: "w", brandId: "b" } } : {})} url="/api/v1/workspaces/w/brands/b/content/p1" item={i} onSaved={saved} onCancel={() => {}} preview={(_p, draft) => ((seen.draft = draft), null)} />);

const typeOf = () => (within(screen.getByRole("group", { name: "Type" })).getByRole("radio", { checked: true }) as HTMLInputElement).value;
const choose = (label: string) => fireEvent.click(within(screen.getByRole("group", { name: "Type" })).getByRole("radio", { name: label }));
const add = (key: string) => {
  photo.next = key;
  fireEvent.click(screen.getByRole("button", { name: "Add from library" }));
  fireEvent.click(screen.getByRole("button", { name: "Use it" }));
};
const pictures = () => screen.queryByRole("list", { name: "Pictures, in posting order" })?.querySelectorAll("li").length ?? 0;
const save = () => fireEvent.submit(screen.getByRole("form", { name: "Edit draft" }));
const saveButton = () => screen.getByRole("button", { name: /Save as v4/ }) as HTMLButtonElement;

beforeEach(() => {
  sent = [];
  saved.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    const json = (b: object) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    if (url.startsWith("https://storage.example")) return new Response(null, { status: 200 });
    if (url.endsWith("/reels/uploads")) return json({ uploadId: "up1", url: "https://storage.example/put", headers: {} });
    if (url.endsWith("/reels/uploads/up1")) return json({ status: "VERIFIED", key: "w/b/clip.mp4", previewUrl: "https://s/clip.mp4", short: true });
    if (init?.method !== "POST") return json({ videoUrl: stored.url, hasVideo: true });
    sent.push(JSON.parse(String(init?.body)));
    return json({});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Type control", () => {
  it("offers Post, Carousel and Reel, in that order, with the post's own chosen", () => {
    edit(item("INSTAGRAM_CAROUSEL", { photoKeys: keys(3) }));
    expect(within(screen.getByRole("group", { name: "Type" })).getAllByRole("radio").map((r) => (r as HTMLInputElement).value)).toEqual(["INSTAGRAM_POST", "INSTAGRAM_CAROUSEL", "INSTAGRAM_REEL"]);
    expect(typeOf()).toBe("INSTAGRAM_CAROUSEL");
    expect(saveButton().disabled).toBe(true);
  });
  it.each([
    ["the server names no types (a Studio reel, Facebook)", item("FACEBOOK_POST"), true],
    ["an older server says nothing", item("INSTAGRAM_POST", {}, { changeTypes: undefined }), true],
    ["the drawer's form", item("INSTAGRAM_POST"), false],
  ])("isn't there when %s", (_why, i, page) => {
    edit(i, page);
    expect(screen.queryByRole("group", { name: "Type" })).toBeNull();
  });
});

describe("Instagram's hashtag limit", () => {
  it("counts the caption's too, once each, and stops the save past 5", async () => {
    edit(item("INSTAGRAM_POST", { caption: "Oak #a #b", hashtags: ["#b", "#c", "#d"] }));
    expect(screen.getByText("4/5")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Caption/), { target: { value: "Oak #a #b #e #f" } });
    expect(screen.getByText("6/5")).toBeTruthy();
    save();
    expect((await screen.findByRole("alert")).textContent).toBe("Instagram allows 5 hashtags at most.");
    expect(sent).toEqual([]);
  });
  it("elsewhere only the list is counted", () => {
    edit(item("LINKEDIN_POST", { caption: "Oak #a #b", hashtags: ["#b", "#c"] }));
    expect(screen.getByText("2/5")).toBeTruthy();
  });
});

describe("a saved reel's video", () => {
  const upload = async () => {
    fireEvent.click(screen.getByRole("checkbox", { name: /I have the rights/ }));
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "oak.mp4", { type: "video/mp4" })] } });
    await screen.findByText("oak.mp4");
  };
  it("is shown, can be kept, and is replaced as a new version", async () => {
    edit(item("INSTAGRAM_REEL", { videoKey: "w/b/old.mp4" }));
    expect((await screen.findByLabelText("Preview of The video on v3")).getAttribute("src")).toBe("https://s/old.mp4");
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Change video" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep the video on v3" }));
    fireEvent.click(screen.getByRole("button", { name: "Change video" }));
    await upload();
    expect(seen.draft!.body.videoKey).toBe("w/b/clip.mp4");
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ body: { videoKey: "w/b/clip.mp4" } });
    expect(sent[0]).not.toHaveProperty("channel");
  });
  it("says when it can't be shown, and can still be changed", async () => {
    stored.url = null;
    edit(item("INSTAGRAM_REEL", { videoKey: "w/b/old.mp4" }));
    expect(await screen.findByText("Can’t preview this video here.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change video" })).toBeTruthy();
    stored.url = "https://s/old.mp4";
  });
  it("a reel saved without one asks for it; a Studio reel and the drawer show none", () => {
    edit(item("INSTAGRAM_REEL"));
    expect(screen.getByRole("button", { name: "Choose a video" })).toBeTruthy();
    cleanup();
    edit(item("INSTAGRAM_REEL", { videoKey: "w/b/old.mp4" }, { studio: true, changeTypes: [] }));
    expect(screen.queryByRole("heading", { name: "Video" })).toBeNull();
    cleanup();
    edit(item("INSTAGRAM_REEL", { videoKey: "w/b/old.mp4" }), false);
    expect(screen.queryByRole("heading", { name: "Video" })).toBeNull();
  });
});

describe("changing the type", () => {
  it("a second picture makes a post a carousel, says so, and is sent with its type", async () => {
    edit(item("INSTAGRAM_POST"));
    expect(screen.queryByText(/Remove a picture to add another/)).toBeNull();
    add("w/b/new.jpg");
    expect(typeOf()).toBe("INSTAGRAM_CAROUSEL");
    expect(screen.getByRole("status").textContent).toBe("Now a carousel: an Instagram post with 2 to 10 pictures.");
    expect(screen.getByLabelText(/^Slides/)).toBeTruthy();
    expect(getUnsaved().entries).toHaveLength(1);
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent[0]).toMatchObject({ action: "edit", version: 3, channel: "INSTAGRAM_CAROUSEL", body: { photoKeys: ["w/b/p1.jpg", "w/b/new.jpg"] } });
    expect(sent[0]!.body).not.toHaveProperty("channel");
  });

  it("a picture added and Post chosen again: says one is too many and keeps the cover on one click", async () => {
    edit(item("INSTAGRAM_POST"));
    add("w/b/new.jpg");
    choose("Post");
    expect(screen.getByText("An Instagram post takes 1 picture.")).toBeTruthy();
    save();
    expect((await screen.findByRole("alert")).textContent).toBe("An Instagram post takes 1 picture.");
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Keep only the cover" }));
    expect(pictures()).toBe(1);
    await waitFor(() => expect((document.activeElement as HTMLInputElement).value).toBe("INSTAGRAM_POST"));
  });

  it("an old post with more pictures than it takes still saves its text", async () => {
    edit(item("INSTAGRAM_POST", { photoKeys: keys(3) }));
    expect(screen.queryByText("An Instagram post takes 1 picture.")).toBeNull();
    fireEvent.change(screen.getByLabelText(/^Caption/), { target: { value: "New words" } });
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
  });

  it("an added picture still shows after a look at Reel", () => {
    edit(item("INSTAGRAM_CAROUSEL", { photoKeys: keys(2) }));
    add("w/b/new.jpg");
    choose("Reel");
    choose("Carousel");
    expect(screen.getByRole("img", { name: "Picture 3" }).getAttribute("src")).toBe("https://s/w/b/new.jpg");
  });

  it("the place that reads a change out is there before there is one, and the choice looks off while a video uploads", () => {
    edit(item("INSTAGRAM_POST"));
    expect(screen.getByRole("status").className).toContain("sr-only");
    expect(screen.getByRole("group", { name: "Type" }).className).toContain("disabled:opacity-50");
  });

  it("an older server's post keeps its one picture and its line", () => {
    edit(item("INSTAGRAM_POST", {}, { changeTypes: undefined }));
    expect((screen.getByRole("button", { name: "Add from library" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Remove a picture to add another/)).toBeTruthy();
  });

  it("takes no 11th picture", () => {
    edit(item("INSTAGRAM_CAROUSEL", { photoKeys: keys(10) }));
    expect((screen.getByRole("button", { name: "Add from library" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a carousel left with one picture stays one, and offers to be a post", async () => {
    edit(item("INSTAGRAM_CAROUSEL", { photoKeys: keys(2) }));
    fireEvent.click(screen.getByRole("button", { name: "Remove picture 2" }));
    expect(typeOf()).toBe("INSTAGRAM_CAROUSEL");
    fireEvent.click(screen.getByRole("button", { name: "Make it a post" }));
    expect(typeOf()).toBe("INSTAGRAM_POST");
    await waitFor(() => expect((document.activeElement as HTMLInputElement).value).toBe("INSTAGRAM_POST"));
  });

  it("a carousel of three can't be saved as a post until only the cover is kept; going back brings the pictures back", async () => {
    edit(item("INSTAGRAM_CAROUSEL", { photoKeys: keys(3), slides: ["a", "b", "c"] }));
    choose("Post");
    expect(screen.getByText("An Instagram post takes 1 picture.")).toBeTruthy();
    expect(screen.getByText("The slides stay on v3.")).toBeTruthy();
    expect(screen.queryByLabelText(/^Slides/)).toBeNull();
    save();
    expect((await screen.findByRole("alert")).textContent).toBe("An Instagram post takes 1 picture.");
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Keep only the cover" }));
    expect(pictures()).toBe(1);
    choose("Carousel");
    expect(pictures()).toBe(3);
    expect((screen.getByLabelText(/^Slides/) as HTMLTextAreaElement).value).toBe("a\nb\nc");
    expect(saveButton().disabled).toBe(true);
    choose("Post");
    fireEvent.click(screen.getByRole("button", { name: "Keep only the cover" }));
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent[0]).toMatchObject({ channel: "INSTAGRAM_POST", body: { photoKeys: ["w/b/p1.jpg"], slides: [] } });
  });

  it("to a reel: asks for a video, says what becomes of the pictures, sends the video and pictures changed just before", async () => {
    edit(item("INSTAGRAM_CAROUSEL", { photoKeys: keys(2) }));
    fireEvent.click(screen.getByRole("button", { name: "Move picture 2 earlier" }));
    choose("Reel");
    expect(screen.getByLabelText(/^Script/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add from library" })).toBeNull();
    expect(screen.getByText(/Your pictures aren’t posted with a reel/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /I have the rights/ }));
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "oak.mp4", { type: "video/mp4" })] } });
    await screen.findByText("oak.mp4");
    expect(seen.draft).toMatchObject({ channel: "INSTAGRAM_REEL", body: { videoKey: "w/b/clip.mp4" } });
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent[0]).toMatchObject({ channel: "INSTAGRAM_REEL", body: { videoKey: "w/b/clip.mp4", photoKeys: ["w/b/p2.jpg", "w/b/p1.jpg"] } });
  });

  it("to a reel without a video yet: saves, and says it is needed before approval", async () => {
    edit(item("INSTAGRAM_POST"));
    choose("Reel");
    expect(screen.getByText(/It can’t be approved without one/)).toBeTruthy();
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent[0]).toMatchObject({ channel: "INSTAGRAM_REEL" });
    expect(sent[0]!.body).not.toHaveProperty("videoKey");
  });

  it("a reel to a post leaves its video and script on the old version; back again, nothing changed", async () => {
    edit(item("INSTAGRAM_REEL", { videoKey: "w/b/old.mp4", script: ["One", "Two"] }));
    choose("Post");
    expect(screen.getByText("The video and the script stay on v3.")).toBeTruthy();
    expect(seen.draft!.body).not.toHaveProperty("videoKey");
    choose("Reel");
    expect((screen.getByLabelText(/^Script/) as HTMLTextAreaElement).value).toBe("One\nTwo");
    expect(saveButton().disabled).toBe(true);
    expect(getUnsaved().entries).toEqual([]);
    expect(seen.draft).not.toHaveProperty("channel");
    expect(seen.draft!.body.videoKey).toBe("w/b/old.mp4");
  });

  it("the type alone counts as a change, and an unchanged one isn't sent", async () => {
    edit(item("INSTAGRAM_CAROUSEL", { photoKeys: keys(1) }));
    choose("Post");
    expect(saveButton().disabled).toBe(false);
    choose("Carousel");
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Caption/), { target: { value: "New words" } });
    save();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(sent[0]).not.toHaveProperty("channel");
  });
});
