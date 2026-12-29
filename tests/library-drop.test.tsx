// @vitest-environment jsdom
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LibraryPicker } from "@/components/library/library-picker";
import { MEDIA_MAX_BYTES } from "@/shared";
import { StubXhr } from "./stubs/xhr";

let n = 0;
let brandId = "";
const pointer = (fine: boolean) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: fine)" ? fine : false, addEventListener() {}, removeEventListener() {} }));
beforeEach(() => {
  brandId = `drop${++n}`;
  StubXhr.sent = [];
  pointer(true);
  vi.stubGlobal("XMLHttpRequest", StubXhr);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name: "Oak", website: null, assets: { products: [1, 2].map((i) => ({ title: `Photo w${i}`, kind: null, image: { key: `w${i}`, url: `https://s/w${i}` } })) }, uploads: [] }), { headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const file = (name: string, type = "image/jpeg") => new File(["x"], name, { type });
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));
async function open(props: Partial<Parameters<typeof LibraryPicker>[0]> = {}) {
  render(<LibraryPicker open onOpenChange={() => {}} workspaceId="w" brandId={brandId} canUpload onUse={() => {}} {...props} />);
  await settle();
}
const several = (room: number) => ({ several: { taken: [], room, onUse: () => {} } });
const drag = (type: "dragOver" | "dragLeave" | "drop", at: Element, files: File[] = [], types = ["Files"], relatedTarget: Element | null = null) => {
  const dataTransfer = { types, files, dropEffect: "none" };
  const event = createEvent[type](at, { dataTransfer });
  Object.defineProperty(event, "relatedTarget", { value: relatedTarget });
  fireEvent(at, event);
  return { stopped: event.defaultPrevented, effect: dataTransfer.dropEffect };
};
const drop = async (at: Element, ...files: File[]) => {
  const r = drag("drop", at, files);
  await settle();
  return r;
};
const answer = async (key: string) => {
  act(() => StubXhr.last().answer(201, { key, previewUrl: `https://s/${key}` }));
  await settle();
};
const dialog = () => screen.getByRole("dialog");
const uploadNew = () => screen.getByRole("button", { name: "Upload new" }) as HTMLButtonElement;
const choose = () => screen.queryByRole("button", { name: /^Choose files?$/ }) as HTMLButtonElement | null;
const shade = () => screen.queryByText("Drop to upload");
const alertText = () => screen.getByRole("alert").textContent;

describe("the area", () => {
  it("Upload new opens and closes it, with focus on Choose file, which opens the system window", async () => {
    await open();
    const system = vi.spyOn(document.querySelector<HTMLInputElement>('input[type="file"]')!, "click");
    expect(uploadNew().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(uploadNew());
    expect(system).not.toHaveBeenCalled();
    expect(uploadNew().getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(uploadNew().getAttribute("aria-controls")!)!.contains(choose())).toBe(true);
    expect(document.activeElement).toBe(choose());
    expect(screen.getByText("Drag a picture here, or choose a file")).toBeTruthy();
    expect(screen.getByText(`JPG or PNG, up to ${MEDIA_MAX_BYTES / 1024 / 1024} MB`)).toBeTruthy();
    fireEvent.click(choose()!);
    expect(system).toHaveBeenCalledTimes(1);
    fireEvent.click(uploadNew());
    expect(choose()).toBeNull();
  });

  it("speaks of several pictures when several fit", async () => {
    await open(several(3));
    fireEvent.click(uploadNew());
    expect(screen.getByText("Drag pictures here, or choose files")).toBeTruthy();
    expect(screen.getByText(/^JPG or PNG, up to 4 MB each$/)).toBeTruthy();
    expect(choose()!.textContent).toBe("Choose files");
  });

  it("touch: no area, Upload new opens the photo picker", async () => {
    pointer(false);
    await open();
    const system = vi.spyOn(document.querySelector<HTMLInputElement>('input[type="file"]')!, "click");
    fireEvent.click(uploadNew());
    expect(system).toHaveBeenCalledTimes(1);
    expect(choose()).toBeNull();
    expect(uploadNew().hasAttribute("aria-expanded")).toBe(false);
  });

  it("shows the progress in the one live line, closes when all went up and gives focus back", async () => {
    await open();
    const line = document.querySelector('p[aria-live="polite"]')!;
    fireEvent.click(uploadNew());
    await drop(choose()!, file("a.jpg"));
    const area = document.getElementById(uploadNew().getAttribute("aria-controls")!)!;
    expect(area.contains(line)).toBe(true);
    expect(area.querySelectorAll("[aria-live], [role=alert], [role=status]")).toHaveLength(2);
    expect(line.textContent).toBe("Uploading…");
    expect(choose()!.disabled).toBe(true);
    await answer("up-a");
    expect(line.isConnected).toBe(true);
    expect(line.textContent).toBe("Added 1 photo.");
    expect(choose()).toBeNull();
    expect(document.activeElement).toBe(uploadNew());
    expect(document.querySelector<HTMLInputElement>('input[value="up-a"]')!.checked).toBe(true);
  });

  it("stays open with the message after an error", async () => {
    await open();
    fireEvent.click(uploadNew());
    await drop(choose()!, file("notes.pdf", "application/pdf"));
    expect(alertText()).toBe("notes.pdf isn't a JPG or PNG.");
    await drop(choose()!, file("a.jpg"));
    act(() => StubXhr.last().answer(429, { title: "Too many uploads." }));
    await settle();
    expect(alertText()).toBe("Too many uploads.");
    expect(choose()!.disabled).toBe(false);
  });

  it("full: Choose files is off, a drop is refused, and the area can still be closed", async () => {
    await open(several(1));
    fireEvent.click(uploadNew());
    fireEvent.click(screen.getByRole("checkbox", { name: /w1/ }));
    expect(choose()!.disabled).toBe(true);
    await drop(dialog(), file("a.jpg"));
    expect(alertText()).toBe("No more pictures fit. Untick one first.");
    expect(StubXhr.sent).toHaveLength(0);
    fireEvent.click(uploadNew());
    expect(choose()).toBeNull();
    expect(uploadNew().disabled).toBe(true);
  });
});

describe("dropping on the dialog", () => {
  it("shades it while files are over it, without flicker, until they leave, miss or are dropped", async () => {
    await open();
    const [a, b] = [screen.getByRole("heading"), uploadNew()];
    expect(drag("dragOver", a)).toEqual({ stopped: true, effect: "copy" });
    expect(shade()).toBeTruthy();
    drag("dragLeave", a, [], ["Files"], b);
    expect(shade()).toBeTruthy();
    drag("dragLeave", b); // out of the window
    expect(shade()).toBeNull();
    drag("dragOver", b);
    expect(drag("dragOver", document.body)).toEqual({ stopped: true, effect: "none" });
    expect(shade()).toBeNull();
    drag("dragOver", b);
    await drop(b, file("a.jpg"));
    expect(shade()).toBeNull();
    expect(StubXhr.sent).toHaveLength(1);
  });

  it("stops shading when a drag is cancelled without a word", async () => {
    await open();
    vi.useFakeTimers();
    try {
      drag("dragOver", dialog());
      act(() => void vi.advanceTimersByTime(900));
      drag("dragOver", dialog());
      act(() => void vi.advanceTimersByTime(900));
      expect(shade()).toBeTruthy();
      act(() => void vi.advanceTimersByTime(200));
      expect(shade()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a drop that misses uploads nothing and opens nothing", async () => {
    await open();
    expect((await drop(document.body, file("a.jpg"))).stopped).toBe(true);
    expect(StubXhr.sent).toHaveLength(0);
  });

  it("leaves text alone, and takes no picture dragged from a page", async () => {
    await open();
    expect(drag("dragOver", dialog(), [], ["text/plain"]).stopped).toBe(false);
    const image = ["text/uri-list", "text/html", "Files"];
    expect(drag("dragOver", dialog(), [], image).effect).toBe("none");
    expect(shade()).toBeNull();
    expect(drag("drop", dialog(), [file("a.jpg")], image).stopped).toBe(true);
    expect(StubXhr.sent).toHaveLength(0);
  });

  it("without the right to upload: no area, no shade, and still no page lost", async () => {
    await open({ canUpload: false });
    expect(screen.queryByRole("button", { name: "Upload new" })).toBeNull();
    expect(drag("dragOver", dialog())).toEqual({ stopped: true, effect: "none" });
    expect(shade()).toBeNull();
    expect((await drop(dialog(), file("a.jpg"))).stopped).toBe(true);
    expect(StubXhr.sent).toHaveLength(0);
  });

  it("one picture: takes the first of several files and says so", async () => {
    await open();
    await drop(dialog(), file("a.jpg"), file("b.jpg"), file("c.jpg"));
    await answer("up-a");
    expect(StubXhr.sent).toHaveLength(1);
    expect(alertText()).toBe("Only one picture can be chosen here; the rest of your 3 files were left out.");
  });

  it("several: ticks what went up, and refuses a drop meanwhile", async () => {
    await open(several(5));
    await drop(dialog(), file("a.jpg"), file("b.jpg"), file("folder", ""));
    await drop(dialog(), file("c.jpg"));
    expect(alertText()).toBe("Wait for this upload to finish.");
    drag("dragOver", dialog());
    expect(shade()).toBeNull();
    expect(screen.getAllByText("Wait for this upload to finish.")).toHaveLength(2);
    await answer("up-a");
    await answer("up-b");
    expect(StubXhr.sent).toHaveLength(2);
    expect(alertText()).toBe("folder isn't a JPG or PNG.");
    expect(screen.getByText("2 of 5 selected")).toBeTruthy();
  });
});

it("closed: files are the browser's own again", async () => {
  await open();
  cleanup();
  expect(drag("dragOver", document.body).stopped).toBe(false);
});
