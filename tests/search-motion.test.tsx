// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { anotherDialogOpen, SearchBox, searchPlacement } from "@/components/shell/search-box";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("searchPlacement", () => {
  const button = { left: 300, top: 14, width: 156, height: 44 };
  const desktop = { width: 1440, height: 900 };

  it("grows to the right from the button, its mask the button's outline", () => {
    expect(searchPlacement(button, desktop)).toEqual({ left: 300, top: 14, width: 576, "--search-from": "inset(0 420px calc(100% - 44px) 0px round 16px)" });
  });

  it("moves left just enough near the right edge; the mask stays on the button", () => {
    expect(searchPlacement({ ...button, left: 1000 }, desktop)).toEqual({ left: 848, top: 14, width: 576, "--search-from": "inset(0 268px calc(100% - 44px) 152px round 16px)" });
  });

  it("keeps 16 px from the left edge", () => {
    expect(searchPlacement({ ...button, left: 4 }, desktop)).toMatchObject({ left: 16, width: 576 });
  });

  it("on a phone: the window's width less 8 px a side", () => {
    expect(searchPlacement({ left: 214, top: 14, width: 40, height: 44 }, { width: 390, height: 700 })).toEqual({ left: 8, top: 14, width: 374, "--search-from": "inset(0 128px calc(100% - 44px) 206px round 16px)" });
  });

  it("between the two, as wide as the window lets it", () => {
    expect(searchPlacement(button, { width: 600, height: 800 })).toMatchObject({ left: 8, width: 584 });
    expect(searchPlacement(button, { width: 640, height: 800 })).toMatchObject({ left: 48, width: 576 });
  });

  it("no mask, at the top centre, when the button has no size or is out of the window", () => {
    const centred = { left: 432, top: 16, width: 576 };
    for (const b of [{ ...button, width: 0, height: 0 }, { ...button, top: -50 }, { ...button, left: 1400 }]) expect(searchPlacement(b, desktop)).toEqual(centred);
  });
});

describe("the search panel", () => {
  const field = () => screen.getByRole<HTMLInputElement>("searchbox", { name: "Search" });
  const ctrlK = () => fireEvent.keyDown(window, { key: "k", ctrlKey: true });

  it("has focus at once, keeps its name and hint, and Escape gives focus back to the button", () => {
    render(<SearchBox base="/b" />);
    const button = screen.getByRole("button", { name: /^Search/ });
    fireEvent.click(button);
    expect(document.activeElement).toBe(field());
    expect(screen.getByRole("dialog", { name: "Search this business" }).classList).toContain("search-motion");
    expect(document.getElementById(field().getAttribute("aria-describedby")!)?.textContent).toMatch(/Enter opens the first result/);
    fireEvent.change(field(), { target: { value: "ab" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(document.activeElement).toBe(button);
    // Opened again, it starts empty.
    ctrlK();
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe("");
  });

  it("Ctrl K while it is open keeps what is typed", () => {
    render(<SearchBox base="/b" />);
    ctrlK();
    fireEvent.change(field(), { target: { value: "ab" } });
    ctrlK();
    expect(field().value).toBe("ab");
  });

  it("Ctrl K waits for an open dialog, not for one that is fading out", () => {
    render(<SearchBox base="/b" />);
    const other = document.body.appendChild(document.createElement("div"));
    other.setAttribute("role", "dialog");
    expect(anotherDialogOpen()).toBe(true);
    other.dataset.state = "open";
    ctrlK();
    expect(screen.queryByRole("searchbox")).toBeNull();
    other.dataset.state = "closed";
    expect(anotherDialogOpen()).toBe(false);
    ctrlK();
    expect(document.activeElement).toBe(field());
  });
});
