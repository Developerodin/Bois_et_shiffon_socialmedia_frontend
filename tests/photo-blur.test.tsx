// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PhotoGrid } from "@/components/library/photo-grid";
import type { LibraryPhoto } from "@/shared";

/** The library's tiny previews: shown behind a photo until it loads, gone when it fails, and nothing new without one. */
const BLUR = "data:image/webp;base64,UklGRg==";
const PLAIN = "size-full rounded-xl bg-muted object-cover";
const photo = (over: Partial<LibraryPhoto> = {}): LibraryPhoto => ({ key: "k1", url: "https://s/k1.jpg", title: "Oak table", kind: null, blur: BLUR, ...over });
const empty = { title: "None", body: "None" };
const browse = (p: LibraryPhoto) => <PhotoGrid mode="browse" photos={[p]} label="Photos" empty={empty} />;
const pick = (p: LibraryPhoto) => <PhotoGrid mode="pick" photos={[p]} label="Photos" empty={empty} name="n" selected={null} onSelect={() => {}} />;
const many = (p: LibraryPhoto, taken: string[] = []) => <PhotoGrid mode="pickMany" photos={[p]} label="Photos" empty={empty} name="n" ticked={[]} onToggle={() => {}} taken={taken} full={false} />;
const preview = () => document.querySelector<HTMLImageElement>('img[src^="data:"]');
const real = () => document.querySelector<HTMLImageElement>('img[src^="https:"]')!;
const has = (c: string) => real().classList.contains(c);
/** What the browser says of an image as it is put on the page (jsdom loads none). */
const onMount = (complete: boolean, naturalWidth: number) => {
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(complete);
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(naturalWidth);
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe.each([["browse", browse], ["pick", pick], ["pickMany", many]] as const)("%s", (_, grid) => {
  it("shows the preview, cropped the same way, until the photo loads and fades in", () => {
    onMount(false, 0);
    render(grid(photo()));
    expect(preview()!.className).toMatch(/size-full.*object-cover/);
    expect([preview()!.alt, preview()!.getAttribute("aria-hidden")]).toEqual(["", "true"]);
    expect(has("opacity-0")).toBe(true);
    fireEvent.load(real());
    expect([has("opacity-0"), has("skeleton-reveal")]).toEqual([false, true]);
    expect([real().getAttribute("loading"), real().alt]).toEqual(["lazy", ""]);
  });

  it("shows a photo the browser already has at once, without a fade", () => {
    onMount(true, 1200);
    render(grid(photo()));
    expect([has("opacity-0"), has("skeleton-reveal")]).toEqual([false, false]);
    // The browser still reports the load after that: no late fade.
    fireEvent.load(real());
    expect(has("skeleton-reveal")).toBe(false);
  });

  it("drops the preview when the photo fails, on the page or before it got there", () => {
    onMount(false, 0);
    render(grid(photo()));
    fireEvent.error(real());
    expect(preview()).toBeNull();
    expect(real().className).toBe(PLAIN);
    cleanup();
    onMount(true, 0);
    render(grid(photo()));
    expect(preview()).toBeNull();
    expect(real().className).toBe(PLAIN);
  });

  it("without a preview is the plain picture it was", () => {
    onMount(false, 0);
    render(grid(photo({ blur: undefined })));
    expect(document.querySelectorAll("img")).toHaveLength(1);
    expect(real().className).toBe(PLAIN);
    expect(real().parentElement!.className).toContain("aspect-[4/5]");
  });
});

it("a photo shown without a preview keeps its picture when a later read brings one", () => {
  onMount(false, 0);
  const { rerender } = render(browse(photo({ blur: undefined })));
  const before = real();
  rerender(browse(photo({ url: "https://s/k1.jpg?signed=2" })));
  expect(real()).toBe(before);
  expect(preview()).toBeNull();
});

it("a photo that can't be picked is dimmed with its preview, as one", () => {
  onMount(false, 0);
  render(many(photo(), ["k1"]));
  expect(preview()!.closest(".opacity-50")).toBe(real().closest(".opacity-50"));
  expect(real().closest(".opacity-50")).not.toBeNull();
  cleanup();
  render(many(photo({ blur: undefined }), ["k1"]));
  expect(real().className).toBe(`${PLAIN} opacity-50`);
});

it("the fade is off under reduced motion", () => {
  const css = readFileSync("app/globals.css", "utf8");
  expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^@]*\.skeleton-reveal \{ animation: none; \}/);
});
