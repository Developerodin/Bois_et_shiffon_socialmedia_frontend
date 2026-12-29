// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/workflow/product-picker", () => ({ ProductPicker: () => null }));

import { pickUploads } from "@/components/library/api";
import { LibraryPicker } from "@/components/library/library-picker";
import { getUnsaved } from "@/components/context/unsaved";
import type { ContentItem } from "@/components/workspace/content-panels";
import { DraftEditor } from "@/components/workspace/draft-editor";
import { MediaManager } from "@/components/workspace/post-editor/media-manager";
import { CHANNEL_SPEC } from "@/shared";
import { StubXhr } from "./stubs/xhr";

/** Uploads go by XMLHttpRequest; this passes them to the `fetch` stub below, which answers for the whole server. */
class UploadViaFetch extends StubXhr {
  send(body: unknown) {
    super.send(body);
    void fetch(this.url, { method: this.method, body: body as FormData }).then(async (r) => this.answer(r.status, await r.text()));
  }
}

const file = (name: string) => new File(["x"], name, { type: name.endsWith(".png") ? "image/png" : "image/jpeg" });
// Reads are shared by address, so each test has its own brand.
let brand = 0;
let brandId: string;
let uploads: string[];
let sent: { body: Record<string, unknown>; channel?: string }[];

beforeEach(() => {
  brandId = `b${++brand}`;
  uploads = [];
  sent = [];
  vi.stubGlobal("XMLHttpRequest", UploadViaFetch);
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (url.endsWith("/assets")) {
      const image = (key: string) => ({ key, url: `https://s/${key}` });
      return json({ name: "Oak & Co", website: "https://oak.example", assets: { products: [...["w1.jpg", "w2.jpg", "w3.jpg", "w4.jpg"], "w5.png"].map((k) => ({ title: `Photo ${k}`, kind: null, image: image(k) })) }, uploads: [{ title: "Upload u1", image: image("u1.jpg") }] });
    }
    if (url.endsWith("/media")) {
      const name = ((init!.body as FormData).get("file") as File).name;
      if (name.startsWith("bad")) return json({ title: "Too many uploads. Try again in a while." }, 429);
      uploads.push(name);
      return json({ key: `up-${name}`, previewUrl: `https://s/up-${name}` }, 201);
    }
    if (init?.method === "POST") sent.push(JSON.parse(String(init.body)));
    return json({});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const changed = vi.fn();
const manager = async (channel: string, keys: string[]) => {
  changed.mockClear();
  render(<MediaManager channel={channel} keys={keys} previews={{}} onChange={changed} workspaceId="w" brandId={brandId} />);
  fireEvent.click(screen.getByRole("button", { name: "Add from library" }));
  await screen.findByRole("group", { name: "Photos" });
};
const box = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const tick = (name: RegExp) => fireEvent.click(box(name));
const addButton = () => screen.getByRole("button", { name: /^Add (picture|\d+ pictures)$/ }) as HTMLButtonElement;
const upload = (...names: string[]) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: names.map(file) } });

describe("several pictures at once", () => {
  it("adds them in the order ticked, from both tabs, as one change", async () => {
    await manager("FACEBOOK_POST", ["w1.jpg", "x.jpg"]);
    const { max } = CHANNEL_SPEC.FACEBOOK_POST.media;
    expect(screen.getByRole("dialog", { name: "Add pictures" })).toBeTruthy();
    expect(screen.getByText(`2 in this post · ${max - 2} more fit`)).toBeTruthy();
    expect(box(/In this post/).disabled).toBe(true);
    expect(addButton().disabled).toBe(true);
    tick(/w3/);
    fireEvent.click(screen.getByRole("radio", { name: /Uploads/ }));
    tick(/u1/);
    fireEvent.click(screen.getByRole("radio", { name: /Website/ }));
    tick(/w2/);
    expect(box(/w3.*Number 1 to add/).checked).toBe(true);
    expect(box(/w2.*Number 3 to add/).checked).toBe(true);
    expect(screen.getByText(`3 of ${max - 2} selected`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add 3 pictures" }));
    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed.mock.calls[0]![0]).toEqual(["w1.jpg", "x.jpg", "w3.jpg", "u1.jpg", "w2.jpg"]);
    expect(changed.mock.calls[0]![1].photos.map((p: { url: string }) => p.url)).toEqual(["https://s/w3.jpg", "https://s/u1.jpg", "https://s/w2.jpg"]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("at the limit only ticked ones can change; closing adds nothing and reopening starts empty", async () => {
    await manager("FACEBOOK_POST", Array.from({ length: CHANNEL_SPEC.FACEBOOK_POST.media.max - 2 }, (_, n) => `x${n}.jpg`));
    tick(/w1/);
    tick(/w2/);
    expect(box(/w3/).disabled).toBe(true);
    expect(screen.getByText("No more fit. Untick one to choose another.")).toBeTruthy();
    tick(/w1/);
    expect(box(/w3/).disabled).toBe(false);
    expect(box(/w2.*Number 1 to add/).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(changed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add from library" }));
    expect(screen.getByText("0 of 2 selected")).toBeTruthy();
  });

  it("uploads one by one and ticks what went up, naming what didn't", async () => {
    await manager("FACEBOOK_POST", []);
    upload("a.jpg", "b.png", "bad.jpg", "c.jpg");
    expect(await screen.findByText(/^Not uploaded: bad\.jpg, c\.jpg\. /)).toBeTruthy();
    expect(uploads).toEqual(["a.jpg", "b.png"]);
    await screen.findByText("Uploaded 2 pictures.");
    fireEvent.click(screen.getByRole("button", { name: "Add 2 pictures" }));
    expect(changed.mock.calls[0]![0]).toEqual(["up-a.jpg", "up-b.png"]);
  });

  it("uploads no more than still fit", async () => {
    await manager("FACEBOOK_POST", Array.from({ length: CHANNEL_SPEC.FACEBOOK_POST.media.max - 3 }, (_, n) => `x${n}.jpg`));
    tick(/w1/);
    upload("a.jpg", "b.jpg", "c.jpg");
    await screen.findByText("Uploaded 2 pictures.");
    expect(uploads).toEqual(["a.jpg", "b.jpg"]);
    expect(screen.getByRole("alert").textContent).toBe("Only 2 more fit; only the first 2 of your 3 files are being uploaded.");
    expect(screen.getByRole("button", { name: "Add 3 pictures" })).toBeTruthy();
  });

  it("Instagram: a PNG can't be ticked, and an uploaded one stays in the library", async () => {
    await manager("INSTAGRAM_CAROUSEL", ["w1.jpg"]);
    expect(box(/Instagram needs a JPG.*w5/).disabled).toBe(true);
    upload("a.png", "b.jpg");
    expect(await screen.findByText("Instagram needs a JPG: a.png is in your uploads but not selected.")).toBeTruthy();
    await screen.findByText("Uploaded 2 pictures.");
    fireEvent.click(addButton());
    expect(changed.mock.calls[0]![0]).toEqual(["w1.jpg", "up-b.jpg"]);
  });

  it("three at once make an Instagram post a carousel, said once, with every picture shown and saved", async () => {
    const item = { id: "p1", title: "Oak", channel: "INSTAGRAM_POST", status: "AWAITING_APPROVAL", scheduledFor: null, changeTypes: ["INSTAGRAM_CAROUSEL"], latest: { version: 3, packageHash: "h", body: { hook: "", caption: "Oak table.", hashtags: [], slides: [], script: [], pinTitle: "", altText: "", photoKeys: ["w1.jpg"] }, photoUrls: ["https://s/w1.jpg"] } } as unknown as ContentItem;
    render(<DraftEditor page library={{ workspaceId: "w", brandId }} url="/api/v1/post" item={item} onSaved={() => {}} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Add from library" }));
    await screen.findByRole("group", { name: "Photos" });
    expect(screen.getByText(`1 in this post · ${CHANNEL_SPEC.INSTAGRAM_CAROUSEL.media.max - 1} more fit`)).toBeTruthy();
    tick(/w4/);
    tick(/w2/);
    tick(/w3/);
    fireEvent.click(addButton());
    expect(screen.getAllByText(/^Now a carousel/)).toHaveLength(1);
    expect(within(screen.getByRole("list", { name: "Pictures, in posting order" })).getAllByRole("img").map((i) => i.getAttribute("src"))).toEqual(["https://s/w1.jpg", "https://s/w4.jpg", "https://s/w2.jpg", "https://s/w3.jpg"]);
    expect(getUnsaved().entries).toHaveLength(1);
    fireEvent.submit(screen.getByRole("form", { name: "Edit draft" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ channel: "INSTAGRAM_CAROUSEL", body: { photoKeys: ["w1.jpg", "w4.jpg", "w2.jpg", "w3.jpg"] } });
  });
});

describe("one picture", () => {
  it("a one-picture channel keeps the radios", async () => {
    await manager("INSTAGRAM_POST", []);
    expect(screen.getByRole("dialog", { name: "Add a picture" })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Photo w2.jpg" }));
    fireEvent.click(screen.getByRole("button", { name: "Use photo" }));
    expect(changed.mock.calls[0]![0]).toEqual(["w2.jpg"]);
  });

  it("other callers get one photo, and one file is uploaded", async () => {
    const use = vi.fn();
    render(<LibraryPicker workspaceId="w" brandId={brandId} open onOpenChange={() => {}} canUpload selectedKey="w2.jpg" onUse={use} />);
    await screen.findByRole("group", { name: "Photos" });
    expect((screen.getByRole("radio", { name: "Photo w2.jpg" }) as HTMLInputElement).checked).toBe(true);
    expect(document.querySelector<HTMLInputElement>('input[type="file"]')!.multiple).toBe(false);
    upload("a.png", "b.jpg");
    await screen.findByText("Added 1 photo.");
    fireEvent.click(screen.getByRole("button", { name: "Use photo" }));
    expect(uploads).toEqual(["a.png"]);
    expect(use).toHaveBeenCalledWith({ key: "up-a.png", url: "https://s/up-a.png", title: "Photo", name: "a", kind: null, addedAt: expect.any(String) });
  });
});

it("pickUploads with room for one says which file goes up", () => {
  const r = pickUploads([file("a.jpg"), file("b.jpg")], 1);
  expect(r.files.map((f) => f.name)).toEqual(["a.jpg"]);
  expect(r.errors).toEqual(["Only 1 more fits; only the first of your 2 files is being uploaded."]);
});
