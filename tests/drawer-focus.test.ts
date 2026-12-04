import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { goToSection } from "@/components/workspace/post-review/checks-section";

/**
 * Keyboard focus in the post drawer (review M1, L5, L7). The web's tests run without a DOM: goToSection is exercised
 * on stubbed elements, and the components' wiring is pinned from their source.
 */
const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");
function heading(id: string) {
  return { id, scrollIntoView: vi.fn(), focus: vi.fn() };
}
function page(els: ReturnType<typeof heading>[], reduce = false) {
  vi.stubGlobal("document", { getElementById: (id: string) => els.find((e) => e.id === id) ?? null });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: reduce }) });
}

describe("goToSection", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("scrolls to the heading and moves focus to it without a second scroll", () => {
    const h = heading("checks-h");
    page([h]);
    goToSection("checks-h");
    expect(h.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(h.focus).toHaveBeenCalledWith({ preventScroll: true });
  });
  it("jumps without motion for people who asked for reduced motion", () => {
    const h = heading("draft-h");
    page([h], true);
    goToSection("draft-h", "reel-preview");
    expect(h.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
  });
  it("goes to the fallback when the post has no such section, and nowhere with none", () => {
    const release = heading("release-h");
    const reel = heading("reel-preview");
    page([release, reel]);
    goToSection("preview-h");
    expect(release.focus).toHaveBeenCalledTimes(1);
    goToSection("draft-h", "reel-preview");
    expect(reel.focus).toHaveBeenCalledTimes(1);
    goToSection("brief-h", null);
    expect(release.focus).toHaveBeenCalledTimes(1);
  });
});

describe("the drawer's focus wiring", () => {
  it("the section strip moves focus to the section it goes to (M1)", () => {
    expect(src("components/workspace/post-review/section-strip.tsx")).toContain("goToSection(id, null);");
  });
  it("every heading the strip goes to can take focus, Brief and History included", () => {
    expect(src("components/workspace/post-review/brief-section.tsx")).toMatch(/id="brief-h" data-review tabIndex=\{-1\}/);
    expect(src("components/workspace/release-panel.tsx")).toMatch(/id="history-h" tabIndex=\{-1\}/);
  });
  it("Show vN goes through goToSection, so it respects reduced motion (L7)", () => {
    expect(src("components/workspace/release-panel.tsx")).toContain('const showDraft = () => goToSection("draft-h", "reel-preview");');
  });
  it("after a picture is removed, focus goes to the Preview heading, not the page's start (L5)", () => {
    const s = src("components/workspace/post-review/preview-section.tsx");
    expect(s).toContain('(button?.isConnected ? button : document.getElementById("preview-h"))?.focus({ preventScroll: true });');
    expect(s).toMatch(/await remove\(c\.key, c\.version\);\s+removed\.current = true;/);
  });
});

describe("the remove button's touch area (review L4)", () => {
  it("sits 4 px out from the corner with a 16 px gap, so its 44 px area ends before the next picture", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("components/workspace/post-review/preview-section.tsx", "utf8");
    expect(src).toContain('<ul aria-label="Pictures" className="flex flex-wrap gap-4">');
    expect(src).toContain('className="absolute -right-1 -top-1 grid size-6');
    expect(src).toContain("before:-inset-2.5");
  });
});
