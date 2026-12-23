// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LibraryPicker } from "@/components/library/library-picker";
import { PhotoGrid } from "@/components/library/photo-grid";
import type { LibraryPhoto } from "@/shared";

/** The library's small copies: shown in the tiles in place of the full picture, which stays what is picked and posted. */
const BLUR = "data:image/webp;base64,UklGRg==";
const FULL = "https://s/k1.jpg";
const SMALL = "https://s/k1-small.webp";
const photo = (over: Partial<LibraryPhoto> = {}): LibraryPhoto => ({ key: "k1", url: FULL, title: "Oak table", kind: null, blur: BLUR, smallUrl: SMALL, ...over });
const grid = (p: LibraryPhoto) => <PhotoGrid mode="browse" photos={[p]} label="Photos" empty={{ title: "None", body: "None" }} />;
const real = () => document.querySelector<HTMLImageElement>('img[src^="https:"]')!;
const preview = () => document.querySelector('img[src^="data:"]');
const onMount = (complete: boolean, naturalWidth: number) => {
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(complete);
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(naturalWidth);
};

beforeEach(() => onMount(false, 0));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each([["with a preview", BLUR], ["without one", undefined]])("a tile %s", (_, blur) => {
  it("shows the small copy, lazily, in the same box", () => {
    render(grid(photo({ blur })));
    expect([real().src, real().alt, real().getAttribute("loading")]).toEqual([SMALL, "", "lazy"]);
    expect(real().className).toMatch(/size-full.*object-cover/);
  });

  it("falls back to the full picture once when the copy fails", () => {
    render(grid(photo({ blur })));
    fireEvent.error(real());
    expect(real().src).toBe(FULL);
    expect(Boolean(preview())).toBe(Boolean(blur)); // the preview stays while the full one loads
    fireEvent.error(real());
    expect(real().src).toBe(FULL);
    expect(preview()).toBeNull();
  });

  it("stays on the full picture when the library is read again with a new link", () => {
    const { rerender } = render(grid(photo({ blur })));
    fireEvent.error(real());
    rerender(grid(photo({ blur, smallUrl: `${SMALL}?signed=2` })));
    expect(real().src).toBe(FULL);
  });

  it("falls back when the copy had failed before the tile was on the page", () => {
    onMount(true, 0);
    render(grid(photo({ blur })));
    expect(real().src).toBe(FULL);
  });

  it("shows the full picture when there is no copy", () => {
    render(grid(photo({ blur, smallUrl: undefined })));
    expect(real().src).toBe(FULL);
  });
});

it("fades the full picture in after the copy failed", () => {
  render(grid(photo()));
  fireEvent.error(real());
  expect(real().classList.contains("opacity-0")).toBe(true);
  fireEvent.load(real());
  expect(real().classList.contains("skeleton-reveal")).toBe(true);
});

it("a picked photo keeps its key and full link", async () => {
  const image = { key: "k1", url: FULL, blur: BLUR, smallUrl: SMALL };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name: "Oak", website: null, assets: { products: [{ title: "Oak table", kind: null, image }] }, uploads: [] }), { headers: { "content-type": "application/json" } })));
  const onUse = vi.fn();
  render(<LibraryPicker workspaceId="w" brandId="b-small" open onOpenChange={() => {}} canUpload={false} onUse={onUse} />);
  fireEvent.click(await screen.findByRole("radio", { name: /Oak table/ }));
  expect(real().src).toBe(SMALL);
  fireEvent.click(screen.getByRole("button", { name: "Use photo" }));
  expect(onUse.mock.calls[0]![0]).toMatchObject({ key: "k1", url: FULL });
});
