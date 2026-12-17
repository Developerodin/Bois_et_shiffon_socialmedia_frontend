// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MonthGrid } from "@/components/calendar/month-grid";
import { PlatformFilter } from "@/components/filters/platform-filter";
import { menuOrigin } from "@/lib/menu-motion";
import { popoverPlacement } from "@/lib/platform-filter";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("menuOrigin", () => {
  const origin = (t: { top: number; bottom: number; right: number }, vw: number, vh: number) => menuOrigin(popoverPlacement(t, vw, vh), t.right);

  it("below the control: the top edge, at the corner it lines up with", () => {
    expect(origin({ top: 100, bottom: 132, right: 1000 }, 1400, 900)).toBe("288px top");
    expect(menuOrigin({ left: 40, width: 288, top: 10 }, 40)).toBe("0px top");
  });
  it("above it: the bottom edge", () => {
    expect(origin({ top: 700, bottom: 732, right: 600 }, 1400, 800)).toBe("288px bottom");
  });
  it("moved sideways to fit: still from the control", () => {
    expect(origin({ top: 100, bottom: 132, right: 120 }, 390, 844)).toBe("112px top");
    expect(menuOrigin({ left: 712, width: 288, top: 10 }, 857)).toBe("145px top");
  });
  it("never outside the box", () => {
    expect(menuOrigin({ left: 8, width: 264, top: 10 }, 300)).toBe("264px top");
    expect(menuOrigin({ left: 8, width: 264 }, 0)).toBe("0px bottom");
  });
});

describe("the platform filter's closing", () => {
  function Filter() {
    const [chosen, setChosen] = useState<string[]>([]);
    return <PlatformFilter options={[{ value: "x", label: "X", count: 1, icon: null }, { value: "instagram", label: "Instagram", count: 2, icon: null }]} selected={chosen} onChange={setChosen} />;
  }
  const trigger = () => screen.getByRole("button", { name: /^Platforms/ });
  const box = () => screen.queryByRole("dialog", { name: "Filter by platforms" });

  it("a press outside fades it: 100 ms more on screen with its list as it was, then gone; opened again it starts fresh", () => {
    render(<Filter />);
    fireEvent.click(trigger());
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
    expect(box()!.classList).toContain("menu-motion");
    expect(box()!.style.transformOrigin).toMatch(/px (top|bottom)$/);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "insta" } });
    fireEvent.pointerDown(document.body);
    expect(box()!.dataset.state).toBe("closed");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    pass(99);
    expect(box()).not.toBeNull();
    pass(1);
    expect(box()).toBeNull();
    fireEvent.click(trigger());
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("Escape closes it at once, with focus on its button", () => {
    render(<Filter />);
    fireEvent.click(trigger());
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("opened again while it fades, it stays open and has focus", () => {
    render(<Filter />);
    fireEvent.click(trigger());
    fireEvent.pointerDown(document.body);
    trigger().focus();
    pass(50);
    fireEvent.click(trigger(), { detail: 1 });
    pass(500);
    expect(box()!.dataset.state).toBe("open");
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });
});

describe("the calendar's day popover", () => {
  it("grows from its day, also where it was moved left to fit, and says when it is closing", () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
    // A 700 px wide month, its last column 100 px wide at 600.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return (this.dataset.day ? { left: 600, right: 700, top: 100, bottom: 150 } : { left: 0, right: 700, top: 0, bottom: 800, width: 700 }) as DOMRect;
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(700);
    render(
      <MonthGrid month={{ y: 2026, m: 11 }} headId="h" byDay={new Map([["2026-12-06", [{ id: "a" }]]])} idOf={(i) => i.id} selectedId={null} onOpen={() => undefined} card={() => null} dayList={() => null} summary={() => ({ title: "A", time: null, status: "Draft" })} tone={() => "good"} noun={["post", "posts"]} emptyMonth="None" gate={(c) => c} loaded />,
    );
    const day = document.querySelector<HTMLElement>('[data-day="2026-12-06"]')!;
    fireEvent.click(day);
    const pop = screen.getByRole("dialog");
    expect([pop.style.left, pop.style.transformOrigin, pop.dataset.state]).toEqual(["412px", "188px top", "open"]);
    fireEvent.keyDown(pop, { key: "Escape" });
    expect(pop.dataset.state).toBe("closed");
    expect(document.activeElement).toBe(day);
  });
});
