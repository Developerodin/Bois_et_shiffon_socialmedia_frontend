// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryBoard } from "@/components/library/library-board";
import { LibraryPicker } from "@/components/library/library-picker";
import { StatusLines } from "@/components/library/upload-parts";
import { ApiError, request } from "@/components/settings/api";
import { AddPictures } from "@/components/workspace/release-panel";
import { CLIENT_TAG, NET_MESSAGE } from "@/lib/net";
import { StubXhr } from "./stubs/xhr";

let n = 0;
let brandId = "";
beforeEach(() => {
  brandId = `u${++n}`;
  StubXhr.sent = [];
  vi.stubGlobal("XMLHttpRequest", StubXhr);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name: "Oak", website: null, location: null, category: null, assets: null, uploads: [], preferences: { tones: [] } }), { headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
const drive = async (fn: () => void) => {
  act(fn);
  await settle();
};
const pick = async (...names: string[]) => {
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: names.map(file) } });
  await settle();
};

describe("request with onUpload", () => {
  const upload = (onUpload = vi.fn()) => {
    const body = new FormData();
    body.append("file", file("a.jpg"));
    const answer = request<{ key: string }>("/api/v1/media", { method: "POST", body, headers: {}, timeoutMs: 60_000, onUpload });
    return { body, onUpload, answer };
  };

  it("sends the same request once: the body, the client's name, the time limit, no content type of its own", async () => {
    const { body, onUpload, answer } = upload();
    const x = StubXhr.last();
    expect([x.method, x.url, x.body, x.timeout]).toEqual(["POST", "/api/v1/media", body, 60_000]);
    expect(x.headers).toEqual({ "x-client": CLIENT_TAG }); // the browser adds the multipart boundary
    x.progress(1, 3);
    x.progress(299, 300);
    x.progress(300, 300);
    x.answer(201, { key: "k" });
    expect(await answer).toEqual({ key: "k" });
    expect(onUpload.mock.calls.map((c) => c[0])).toEqual([33, 99, 100]);
    expect(StubXhr.sent).toHaveLength(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports nothing when the browser can't tell the size", async () => {
    const { onUpload, answer } = upload();
    StubXhr.last().progress(10, 0, false);
    StubXhr.last().sentAll(0, false);
    StubXhr.last().answer(201, { key: "k" });
    await answer;
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("fails as every request does: the server's words, status and body; a gateway page; too slow; unreachable", async () => {
    const failure = async (end: (x: StubXhr) => void) => {
      const { answer } = upload();
      end(StubXhr.last());
      return answer.then(() => null, (e: ApiError) => e);
    };
    const refused = await failure((x) => x.answer(409, { title: "Full", detail: "The library is full.", code: "library.full" }, "application/problem+json"));
    expect(refused).toBeInstanceOf(ApiError);
    expect(refused).toMatchObject({ status: 409, message: "The library is full.", code: "library.full", data: { title: "Full" } });
    expect(await failure((x) => x.answer(413, "<html>", "text/html"))).toMatchObject({ status: 413, message: "Request failed (413)" });
    expect(await failure((x) => x.answer(502, "<html>", "text/html"))).toMatchObject({ status: 0, message: NET_MESSAGE["server-down"] });
    expect(await failure((x) => x.fail("timeout"))).toMatchObject({ status: 0, message: NET_MESSAGE.timeout });
    expect(await failure((x) => x.fail())).toMatchObject({ status: 0, message: NET_MESSAGE.unreachable });
    expect(await failure((x) => x.answer(200, "{\"key\":"))).toMatchObject({ status: 0, message: "The server's reply was cut off. Try again." });
    expect(StubXhr.sent).toHaveLength(6);
  });

  it("offline: fails at once and sends nothing", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(upload().answer).rejects.toMatchObject({ status: 0, message: NET_MESSAGE.offline });
    expect(StubXhr.sent).toHaveLength(0);
  });

  it("goes offline midway: says so", async () => {
    const { answer } = upload();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    StubXhr.last().fail();
    await expect(answer).rejects.toMatchObject({ status: 0, message: NET_MESSAGE.offline });
  });
});

/** What a screen reader gets from an element: its text without the hidden parts. */
const heard = (el: Element) => {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove());
  return copy.textContent;
};
const live = () => document.querySelector('p[aria-live="polite"]')!;

describe("what the person sees and hears", () => {
  it("the percent changes on screen only: the words read out stay the same text", () => {
    const view = render(<StatusLines status="Uploading 2 of 5…" error="" />);
    const words = live().firstChild;
    expect(live().textContent).toBe("Uploading 2 of 5…");
    view.rerender(<StatusLines status="Uploading 2 of 5…" percent={64} error="" />);
    expect(live().textContent).toBe("Uploading 2 of 5 · 64%");
    expect(heard(live())).toBe("Uploading 2 of 5");
    expect(live().firstChild).toBe(words);
  });

  it("the library: percent, Processing, the next file from its own start, then the result", async () => {
    render(<LibraryBoard workspaceId="w" brandId={brandId} canEdit canUpload />);
    await settle();
    await pick("a.jpg", "b.jpg");
    expect(live().textContent).toBe("Uploading 1 of 2…");
    await drive(() => StubXhr.last().progress(64, 100));
    expect(live().textContent).toBe("Uploading 1 of 2 · 64%");
    await drive(() => StubXhr.last().sentAll(100));
    expect(live().textContent).toBe("Processing…");
    await drive(() => StubXhr.last().answer(201, { key: "a", previewUrl: "https://s/a" }));
    expect(live().textContent).toBe("Uploading 2 of 2…");
    await drive(() => StubXhr.last().progress(5, 100));
    await drive(() => StubXhr.last().answer(429, { title: "Too many uploads." }));
    expect(live().textContent).toBe("Added 1 photo.");
    expect(screen.getByText("Too many uploads.").getAttribute("role")).toBe("alert");
  });

  it("the picker shows it too", async () => {
    render(<LibraryPicker open onOpenChange={() => {}} workspaceId="w" brandId={brandId} canUpload onUse={() => {}} />);
    await settle();
    await pick("a.jpg");
    await drive(() => StubXhr.last().progress(12, 100));
    expect(live().textContent).toBe("Uploading · 12%");
    await drive(() => StubXhr.last().sentAll(100));
    expect(live().textContent).toBe("Processing…");
    await drive(() => StubXhr.last().answer(201, { key: "a", previewUrl: "https://s/a" }));
    expect(live().textContent).toBe("Added 1 photo.");
  });

  it("a post's pictures: the button counts, and the words are read out beside it", async () => {
    render(<AddPictures base="/b" requirements={{ provider: "INSTAGRAM", needsImage: true, minImages: 2, maxImages: 10 } as never} counted={{ all: 1, usable: 1 }} version={1} addPhotos={async () => {}} />);
    await pick("a.jpg", "b.jpg");
    await drive(() => StubXhr.last().progress(40, 100));
    const button = document.querySelector("button")!;
    expect(button.textContent).toContain("Uploading 1 of 2 · 40%");
    expect(screen.getByRole("status").textContent).toBe("Uploading 1 of 2");
    await drive(() => StubXhr.last().answer(201, { key: "a", previewUrl: "https://s/a" }));
    await drive(() => StubXhr.last().sentAll(100));
    expect(screen.getByRole("status").textContent).toBe("Processing");
    await drive(() => StubXhr.last().answer(201, { key: "b", previewUrl: "https://s/b" }));
    expect(screen.getByRole("status").textContent).toBe("Uploaded 2 pictures.");
    expect(screen.getByRole("button", { name: "Add pictures" })).toBeTruthy();
  });
});
