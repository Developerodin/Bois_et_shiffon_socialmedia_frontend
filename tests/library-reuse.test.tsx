// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryBoard } from "@/components/library/library-board";
import { LibraryPicker } from "@/components/library/library-picker";
import { StubXhr } from "./stubs/xhr";

/** Uploading a file that is on the list already: the server answers with that photo (`reused`), renewed. */
class UploadViaFetch extends StubXhr {
  send(body: unknown) {
    super.send(body);
    void fetch(this.url, { method: this.method, body: body as FormData }).then(async (r) => this.answer(r.status, await r.text()));
  }
}
let brand = 0;
let brandId: string;
let ups: { key: string; title: string; addedAt: string }[];
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

beforeEach(() => {
  brandId = `reuse-${++brand}`;
  ups = [{ key: "u1.jpg", title: "Bench", addedAt: ago(0) }, { key: "u2.jpg", title: "Oak", addedAt: ago(4) }];
  vi.stubGlobal("XMLHttpRequest", UploadViaFetch);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (String(url).endsWith("/media")) {
      // "oak…" is Oak's file under another name; anything else is new.
      const name = ((init!.body as FormData).get("file") as File).name;
      const old = name.startsWith("oak") ? ups.find((u) => u.key === "u2.jpg") : undefined;
      const now = old ? { ...old, addedAt: ago(0) } : { key: `new-${name}`, title: name, addedAt: ago(0) };
      ups = [now, ...ups.filter((u) => u.key !== now.key)];
      return json({ key: now.key, previewUrl: `https://s/${now.key}`, ...(old ? { reused: true } : {}) }, 201);
    }
    return json({ name: "Oak", website: "https://oak.example", canRemoveUploads: true, summary: null, preferences: { tones: null, contentLanguage: null }, assets: { logo: null, colors: [], colorsEditedAt: null, fonts: [], products: [] }, uploads: ups.map((u) => ({ title: u.title, addedAt: u.addedAt, image: { key: u.key, url: `https://s/${u.key}` } })) });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const choose = (...names: string[]) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: names.map(file) } });
const input = (key: string) => document.querySelector<HTMLInputElement>(`input[value="${key}"]`)!;
const tiles = () => [...document.querySelectorAll<HTMLInputElement>('input[name="picker-photo"]')].map((i) => i.value);
const useMany = vi.fn();
async function picker(several?: { taken: string[]; room: number }) {
  useMany.mockClear();
  render(<LibraryPicker workspaceId="w" brandId={brandId} open onOpenChange={() => {}} canUpload onUse={() => {}} {...(several ? { several: { ...several, onUse: useMany } } : {})} />);
  await screen.findByRole("group", { name: "Photos" });
  expect(tiles()).toEqual(["u1.jpg", "u2.jpg"]);
}

describe("the picker", () => {
  it("one photo: it is there once, on top under Today, and chosen", async () => {
    await picker();
    choose("oak-copy.jpg");
    expect(await screen.findByText("Already in your uploads.")).toBeTruthy();
    expect(tiles()).toEqual(["u2.jpg", "u1.jpg"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Today"]);
    expect(input("u2.jpg").checked).toBe(true);
    expect(screen.getByText("1 photo selected")).toBeTruthy();
    expect(screen.queryByText("oak-copy")).toBeNull(); // it keeps its own name
  });

  it("several: it is ticked, once, and stays ticked when it was", async () => {
    await picker({ taken: [], room: 5 });
    choose("oak.jpg", "oak-2.jpg", "lamp.jpg");
    expect(await screen.findByText("Uploaded 1 picture. 2 already in your uploads.")).toBeTruthy();
    expect(screen.getByText("2 of 5 selected")).toBeTruthy();
    choose("oak.jpg");
    expect(await screen.findByText("Already in your uploads.")).toBeTruthy();
    expect(input("u2.jpg").checked).toBe(true);
    expect(tiles().sort()).toEqual(["new-lamp.jpg", "u1.jpg", "u2.jpg"]);
    fireEvent.click(screen.getByRole("button", { name: /^Add 2/ }));
    expect(useMany.mock.calls[0]![0].map((p: { key: string }) => p.key)).toEqual(["u2.jpg", "new-lamp.jpg"]);
  });

  it("several: one in the post already is neither ticked nor added again", async () => {
    await picker({ taken: ["u2.jpg"], room: 5 });
    choose("oak.jpg");
    expect(await screen.findByText("Already in your uploads.")).toBeTruthy();
    expect(input("u2.jpg").disabled).toBe(true);
    expect(within(input("u2.jpg").closest("label")!).getByText("In this post")).toBeTruthy();
    expect(screen.getByText("0 of 5 selected")).toBeTruthy();
    expect(screen.queryByRole("alert")?.textContent ?? "").toBe("");
  });
});

it("the library page says so too", async () => {
  render(<LibraryBoard workspaceId="w" brandId={brandId} canEdit canUpload />);
  await screen.findByRole("list", { name: "Uploads, Today" });
  choose("oak.jpg");
  expect(await screen.findByText("Already in your uploads.")).toBeTruthy();
  expect(within(screen.getByRole("list", { name: "Uploads, Today" })).getAllByRole("listitem")).toHaveLength(2);
  choose("lamp.jpg", "oak.jpg");
  expect(await screen.findByText("Added 1 photo. 1 already in your uploads.")).toBeTruthy();
});
