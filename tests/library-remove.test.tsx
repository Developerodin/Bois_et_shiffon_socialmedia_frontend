// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryBoard } from "@/components/library/library-board";
import { LibraryPicker } from "@/components/library/library-picker";

/** Removing uploads and their day headings, in the picker and on the library page. */
type Up = { title: string; addedAt?: string; key: string };
let brand = 0;
let brandId: string;
let ups: Up[];
let mayRemove: boolean | undefined;
let fail: boolean;
let removed: string[];

const today = new Date().toISOString();
const old = new Date(Date.now() - 4 * 86_400_000);
const oldDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" }).format(old);

beforeEach(() => {
  brandId = `remove-${++brand}`;
  ups = [{ key: "u1.jpg", title: "Photo", addedAt: today }, { key: "u2.jpg", title: "Photo", addedAt: today }, { key: "u3.jpg", title: "Bench", addedAt: old.toISOString() }];
  mayRemove = true;
  fail = false;
  removed = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (init?.method === "PATCH") {
      if (fail) return json({ title: "Try later" }, 500);
      const { removeUpload } = JSON.parse(String(init.body));
      removed.push(removeUpload);
      ups = ups.filter((u) => u.key !== removeUpload);
    }
    const image = (key: string) => ({ key, url: `https://s/${key}` });
    return json({ name: "Oak", website: "https://oak.example", canRemoveUploads: mayRemove, summary: null, preferences: { tones: null, contentLanguage: null }, assets: { logo: null, colors: [], colorsEditedAt: null, fonts: [], products: [{ title: "Web", kind: null, image: image("w1.jpg") }] }, uploads: ups.map((u) => ({ title: u.title, addedAt: u.addedAt, image: image(u.key) })) });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const use = vi.fn();
type Extra = Partial<Parameters<typeof LibraryPicker>[0]>;
async function picker(extra: Extra = {}) {
  use.mockClear();
  render(<LibraryPicker workspaceId="w" brandId={brandId} open onOpenChange={() => {}} canUpload onUse={use} {...extra} />);
  await screen.findByRole("group", { name: "Photos" });
}
const uploadsTab = () => fireEvent.click(screen.getByRole("radio", { name: /Uploads/ }));
const input = (key: string) => document.querySelector<HTMLInputElement>(`input[value="${key}"]`)!;
const removeOf = (key: string) => within(input(key).closest("div")!).getByRole("button", { name: /^Remove / }) as HTMLButtonElement;
const confirm = () => fireEvent.click(screen.getByRole("button", { name: "Delete photo" }));
const headings = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const KEPT = "Uploads are kept for 7 days. Posts keep their pictures.";

describe("the picker", () => {
  it("one photo: the chosen upload is removed after asking, no longer chosen, and focus stays in the window", async () => {
    await picker({ selectedKey: "u1.jpg" });
    expect(headings()).toEqual(["Today", oldDay]);
    expect(screen.getByText(KEPT)).toBeTruthy();
    expect(input("u1.jpg").checked).toBe(true);
    expect(removeOf("u1.jpg").closest("label")).toBeNull();
    fireEvent.click(removeOf("u1.jpg"));
    expect(removed).toEqual([]);
    expect(screen.getByText("Photo is removed from your uploads. Posts that use it keep it. This can't be undone.")).toBeTruthy();
    confirm();
    await waitFor(() => expect(input("u1.jpg")).toBeNull());
    expect(removed).toEqual(["u1.jpg"]);
    expect(screen.getByText("No photo selected")).toBeTruthy();
    expect(screen.getByText("Select a photo")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Use photo" }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect((document.activeElement as HTMLInputElement).name).toBe("picker-source"));
  });

  it("several: a removed ticked photo gives its place back; one in the post can be removed and stays there", async () => {
    const many = vi.fn();
    await picker({ several: { taken: ["u3.jpg"], room: 2, onUse: many } });
    uploadsTab();
    fireEvent.click(input("u1.jpg"));
    fireEvent.click(input("u2.jpg"));
    expect(screen.getByText("2 of 2 selected")).toBeTruthy();
    // The check is at the top left, the X at the top right.
    const check = input("u1.jpg").closest("label")!.querySelector("span.bg-primary")!;
    expect([check.className.includes("left-2 top-2"), removeOf("u1.jpg").className.includes("right-2 top-2")]).toEqual([true, true]);
    fireEvent.click(removeOf("u1.jpg"));
    confirm();
    expect(await screen.findByText("1 of 2 selected")).toBeTruthy();
    expect(screen.queryByText(/No more fit/)).toBeNull();
    expect(input("u3.jpg").disabled).toBe(true);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete photo" })).toBeNull());
    fireEvent.click(removeOf("u3.jpg"));
    confirm();
    await waitFor(() => expect(removed).toEqual(["u1.jpg", "u3.jpg"]));
    expect(await screen.findByText("1 in this post · 2 more fit")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete photo" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Add picture" }));
    expect(many.mock.calls[0]![0].map((p: { key: string }) => p.key)).toEqual(["u2.jpg"]);
  });

  it("cancelled or refused, the photo stays chosen and focus goes back to its own button, though names repeat", async () => {
    await picker({ selectedKey: "u2.jpg" });
    fireEvent.click(removeOf("u2.jpg"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(removeOf("u2.jpg")));
    fail = true;
    fireEvent.click(removeOf("u2.jpg"));
    confirm();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete photo" })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(removeOf("u2.jpg")));
    expect(screen.getByRole("alert").textContent).not.toBe("");
    expect(input("u2.jpg").checked).toBe(true);
  });

  it("no button on website photos, nor for someone who may not remove, nor from an older server", async () => {
    await picker();
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
    expect(screen.queryByText(KEPT)).toBeNull();
    for (const may of [false, undefined]) {
      cleanup();
      brandId = `remove-${++brand}`;
      mayRemove = may;
      await picker();
      uploadsTab();
      expect(input("u1.jpg")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
    }
  });

  it("opened with a photo that has left the list, nothing is chosen until one is picked", async () => {
    await picker({ selectedKey: "gone.jpg" });
    expect(document.querySelector('input[name="picker-photo"]:checked')).toBeNull();
    expect(screen.getByText("Select a photo")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Use photo" }) as HTMLButtonElement).disabled).toBe(true);
    uploadsTab();
    fireEvent.click(input("u3.jpg"));
    fireEvent.click(screen.getByRole("button", { name: "Use photo" }));
    expect(use.mock.calls[0]![0]).toMatchObject({ key: "u3.jpg", title: "Bench" });
  });
});

describe("the library page", () => {
  it("groups uploads by day, says how long they are kept, and removes one as before", async () => {
    render(<LibraryBoard workspaceId="w" brandId={brandId} canEdit canUpload />);
    await screen.findByRole("list", { name: "Website photos" });
    expect(screen.queryByText(KEPT)).toBeNull();
    uploadsTab();
    expect(screen.getByText(KEPT)).toBeTruthy();
    fireEvent.click(within(screen.getByRole("list", { name: `Uploads, ${oldDay}` })).getByRole("button", { name: "Remove Bench" }));
    confirm();
    await waitFor(() => expect(screen.queryByRole("list", { name: `Uploads, ${oldDay}` })).toBeNull());
    expect(within(screen.getByRole("list", { name: "Uploads, Today" })).getAllByRole("listitem")).toHaveLength(2);
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Add photos"));
  });
});
