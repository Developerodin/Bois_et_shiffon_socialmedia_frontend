// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/shell/brand-zone", async (original) => ({ ...(await original<object>()), useBrandZone: () => ({ zone: "UTC", viewer: "UTC", set: true, known: true, failed: false, retry: () => {} }) }));
vi.mock("@/components/library/library-picker", () => ({ LibraryPicker: () => null }));

import { NewPostDialog } from "@/components/workspace/new-post-dialog";
import { getUnsaved } from "@/components/context/unsaved";

/** New post makes an Instagram reel from a video the person uploads; the upload is shared with the YouTube form. */
const BASE = "/api/v1/workspaces/w/brands/b";
const created = vi.fn();
const changed = vi.fn();
/** What the server answers, per path ending; `check` may wait (a promise), as a real check does. */
let check: () => Promise<object> | object;
let calls: { url: string; body: Record<string, unknown> | null }[];
const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const VERIFIED = { status: "VERIFIED", key: "w/b/clip.mp4", previewUrl: "https://signed.example/clip.mp4", short: true };

beforeEach(() => {
  calls = [];
  check = () => VERIFIED;
  created.mockClear();
  changed.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    if (url.startsWith("https://storage.example")) return new Response(null, { status: 200 });
    if (url.endsWith("/uploads")) return json({ uploadId: "up1", url: "https://storage.example/put", headers: {} }, 201);
    if (url.endsWith("/uploads/up1")) return json(await check());
    if (url.endsWith("/content")) return json({ id: "post1" }, 201);
    return json({});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (channel: string, reelsOn = false) =>
  render(<NewPostDialog base={BASE} canCreate open onOpenChange={changed} onCreated={created} filter={channel} reelsOn={reelsOn} />);
const create = () => screen.getByRole("button", { name: "Create post" }) as HTMLButtonElement;
const caption = () => screen.getByLabelText("Caption") as HTMLTextAreaElement;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const file = (name = "oak.mp4") => new File(["x"], name, { type: "video/mp4" });
const pick = (f = file()) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [f] } });
const tickRights = () => fireEvent.click(screen.getByRole("checkbox", { name: /I have the rights/ }));
const sent = () => calls.filter((c) => c.url.endsWith("/content")).map((c) => c.body!);

describe("New post: Instagram Reel", () => {
  it.each([true, false])("shows the form (Reels on: %s), with the link to Reels only when it is on", (reelsOn) => {
    open("INSTAGRAM_REEL", reelsOn);
    expect(screen.getByText("Write its caption and add your video, now or later. It goes straight to approval; the quality check is optional.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choose a video" })).toBeTruthy();
    expect(screen.getByText(/up to 300 MB, 3 seconds to 15 minutes/)).toBeTruthy();
    expect(caption()).toBeTruthy();
    expect(screen.queryByText("Image")).toBeNull();
    expect(screen.queryAllByRole("link", { name: "Reels" })).toHaveLength(reelsOn ? 1 : 0);
  });

  it("asks for the rights before a file can be chosen", () => {
    open("INSTAGRAM_REEL");
    expect((screen.getByRole("button", { name: "Choose a video" }) as HTMLButtonElement).disabled).toBe(true);
    tickRights();
    expect((screen.getByRole("button", { name: "Choose a video" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("says what is missing until it can be created, then sends exactly the reel", async () => {
    open("INSTAGRAM_REEL");
    expect(create().disabled).toBe(true);
    expect(screen.getByText("Write the reel's caption.")).toBeTruthy();
    tickRights();
    pick();
    await screen.findByText("oak.mp4");
    expect(calls[0]).toEqual({ url: `${BASE}/reels/uploads`, body: { contentType: "video/mp4", bytes: 1, rightsConfirmed: true } });
    expect(screen.getByText("Write the reel's caption.")).toBeTruthy();
    type(caption(), "#a #b #c #d #e #f");
    expect(screen.getByText("Instagram takes 5 hashtags at most.")).toBeTruthy();
    expect(screen.getByText("6/5 hashtags")).toBeTruthy();
    expect(create().disabled).toBe(true);
    type(caption(), "  Oak, oiled by hand #oak ");
    expect(create().disabled).toBe(false);
    fireEvent.click(create());
    await waitFor(() => expect(created).toHaveBeenCalledWith("post1"));
    expect(sent()).toEqual([{ channel: "INSTAGRAM_REEL", text: "Oak, oiled by hand #oak", videoKey: "w/b/clip.mp4", requestId: expect.any(String) }]);
  });

  it("can be saved without its video, saying it is needed before approval", async () => {
    open("INSTAGRAM_REEL");
    expect(screen.getByText(/can’t be approved or published without it/)).toBeTruthy();
    type(caption(), "Oak");
    fireEvent.click(create());
    await waitFor(() => expect(created).toHaveBeenCalledWith("post1"));
    expect(sent()).toEqual([{ channel: "INSTAGRAM_REEL", text: "Oak", requestId: expect.any(String) }]);
  });

  it("shows why a video was refused, and takes a second one", async () => {
    check = () => ({ status: "REJECTED", reason: "A reel lasts at least 3 seconds." });
    open("INSTAGRAM_REEL");
    tickRights();
    pick(file("short.mp4"));
    expect((await screen.findByRole("alert")).textContent).toBe("A reel lasts at least 3 seconds.");
    check = () => VERIFIED;
    pick(file("long.mp4"));
    await screen.findByText("long.mp4");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a server that doesn't name the checked video is an error, not a post without one", async () => {
    check = () => ({ ...VERIFIED, key: undefined });
    open("INSTAGRAM_REEL");
    tickRights();
    pick();
    expect((await screen.findByRole("alert")).textContent).toBe("The server didn't name the checked video. Reload and try again.");
    expect(create().disabled).toBe(true);
  });

  it("while uploading: text typed stays, the channel and the dialog hold still, leaving the page asks", async () => {
    let finish!: (v: object) => void;
    check = () => new Promise<object>((r) => (finish = r));
    open("instagram", true);
    type(screen.getByLabelText("Channel"), "INSTAGRAM_REEL");
    tickRights();
    pick();
    await screen.findByRole("button", { name: "Checking the video…" });
    expect((screen.getByLabelText("Channel") as HTMLSelectElement).disabled).toBe(true);
    expect(getUnsaved().entries).toMatchObject([{ noBar: true }]);
    // The way out to Reels would close the dialog and lose the upload.
    expect(screen.queryByRole("link", { name: "Reels" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(changed).not.toHaveBeenCalled();
    type(caption(), "Typed meanwhile");
    await act(async () => finish(VERIFIED));
    await screen.findByText("oak.mp4");
    expect(caption().value).toBe("Typed meanwhile");
    expect(getUnsaved().entries).toEqual([]);
    expect((screen.getByLabelText("Channel") as HTMLSelectElement).disabled).toBe(false);
  });

  it("another channel never gets the video, and coming back keeps it", async () => {
    open("meta");
    type(screen.getByLabelText("Channel"), "INSTAGRAM_REEL");
    tickRights();
    pick();
    await screen.findByText("oak.mp4");
    type(screen.getByLabelText("Channel"), "WRITTEN"); // on the Meta calendar Facebook is ticked
    type(screen.getByLabelText("Text"), "Oak");
    fireEvent.click(create());
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).not.toHaveProperty("videoKey");
    type(screen.getByLabelText("Channel"), "INSTAGRAM_REEL");
    expect(screen.getByText("oak.mp4")).toBeTruthy();
  });

  it("says when the browser can't show the video, which can still be posted", async () => {
    open("INSTAGRAM_REEL");
    tickRights();
    pick();
    fireEvent.error(await screen.findByLabelText("Preview of oak.mp4"));
    expect(screen.getByText("Can’t preview this video here.")).toBeTruthy();
    type(caption(), "Oak");
    expect(create().disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Change video" }));
    expect(screen.getByRole("button", { name: "Choose a video" })).toBeTruthy();
  });
});

describe("New post: YouTube shares the upload", () => {
  it("keeps the title typed while the clip uploads, and asks before the page is left", async () => {
    let finish!: (v: object) => void;
    check = () => new Promise<object>((r) => (finish = r));
    open("YOUTUBE_VIDEO");
    tickRights();
    pick();
    await screen.findByRole("button", { name: "Checking the video…" });
    expect(calls[0]!.url).toBe(`${BASE}/youtube/uploads`);
    expect(getUnsaved().entries).toHaveLength(1);
    type(screen.getByLabelText("Title"), "Oak care");
    await act(async () => finish(VERIFIED));
    await screen.findByText("oak.mp4");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Oak care");
  });
});
