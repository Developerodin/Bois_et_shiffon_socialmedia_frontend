// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JumpToTop } from "@/components/agents/drawer/jump-to-top";

let scroller: HTMLDivElement;
let top = 0;
const scrollTo = vi.fn();
function setup(onJumped = vi.fn()) {
  render(createElement(JumpToTop, { label: "200 of 255", onJumped }), { container: scroller.appendChild(document.createElement("div")) });
  return onJumped;
}
const scrollBy = (y: number) => {
  top = y;
  act(() => void scroller.dispatchEvent(new Event("scroll")));
};
const reducedMotion = (on: boolean) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: on && q.includes("reduce"), media: q }));

beforeEach(() => {
  top = 0;
  scrollTo.mockReset();
  // Runs the frame at once (returns 0, so the throttle sees no frame pending).
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => (cb(0), 0));
  reducedMotion(false);
  scroller = document.createElement("div");
  scroller.setAttribute("data-peek-body", "");
  Object.defineProperty(scroller, "clientHeight", { get: () => 600 });
  Object.defineProperty(scroller, "scrollTop", { get: () => top });
  scroller.scrollTo = scrollTo as unknown as typeof scroller.scrollTo;
  document.body.append(scroller);
});
afterEach(() => {
  cleanup();
  scroller.remove();
  vi.unstubAllGlobals();
});

describe("JumpToTop", () => {
  it("shows only once the drawer is scrolled past 1.5 of its heights, and hides again above it", () => {
    setup();
    expect(screen.queryByRole("button")).toBeNull();
    scrollBy(900);
    expect(screen.queryByRole("button")).toBeNull();
    scrollBy(901);
    expect(screen.getByRole("button").textContent).toBe("Jump to Top · 200 of 255");
    scrollBy(100);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("scrolls the drawer to the top smoothly, then hands focus over", () => {
    const onJumped = setup();
    scrollBy(2000);
    fireEvent.click(screen.getByRole("button"));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(onJumped).toHaveBeenCalledTimes(1);
  });

  it("jumps without the smooth scroll under reduced motion", () => {
    reducedMotion(true);
    setup();
    scrollBy(2000);
    fireEvent.click(screen.getByRole("button"));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
  });
});
