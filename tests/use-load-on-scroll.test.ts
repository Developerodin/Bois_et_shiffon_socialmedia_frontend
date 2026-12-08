// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBarHeightVar } from "@/components/shell/use-bar-height-var";
import { useLoadOnScroll } from "@/components/workspace/use-load-on-scroll";
import { StubIntersectionObserver } from "./stubs/intersection-observer";

type Box = { top: number; height: number; width?: number };
const rect = ({ top, height, width = 400 }: Box) => ({ top, bottom: top + height, left: 0, right: width, width, height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
const place = (el: HTMLElement, box: Box) => (el.getBoundingClientRect = () => rect(box));

let scroller: HTMLDivElement;
let sentinel: HTMLDivElement;
beforeEach(() => {
  StubIntersectionObserver.reset();
  vi.stubGlobal("IntersectionObserver", StubIntersectionObserver);
  scroller = document.createElement("div");
  scroller.setAttribute("data-peek-body", "");
  const list = document.createElement("div");
  sentinel = document.createElement("div");
  list.append(sentinel);
  scroller.append(list);
  document.body.append(scroller);
  place(scroller, { top: 0, height: 600 });
  place(sentinel, { top: 3000, height: 1 }); // far below: not in view
});
afterEach(() => {
  cleanup();
  scroller.remove();
  vi.unstubAllGlobals();
});

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

/** The hook, with its callback ref given the sentinel as React would on mount. */
function setup(on: boolean, load: () => unknown) {
  const r = renderHook(({ on }) => useLoadOnScroll(on, load), { initialProps: { on } });
  act(() => r.result.current(sentinel));
  return r;
}

describe("useLoadOnScroll", () => {
  it("observes from the drawer's scroller, about a page ahead, and loads when the sentinel comes near", () => {
    const load = vi.fn(() => deferred().promise);
    setup(true, load);
    const io = StubIntersectionObserver.last();
    expect(io.root).toBe(scroller);
    expect(io.rootMargin).toBe("0px 0px 600px 0px");
    expect(load).not.toHaveBeenCalled();
    place(sentinel, { top: 900, height: 1 });
    act(() => io.trigger([{ isIntersecting: true }]));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("doesn't load while off", () => {
    const load = vi.fn(() => deferred().promise);
    place(sentinel, { top: 500, height: 1 });
    const { rerender } = setup(false, load);
    expect(StubIntersectionObserver.instances).toHaveLength(0);
    expect(load).not.toHaveBeenCalled();
    rerender({ on: true });
    expect(load).toHaveBeenCalledTimes(1);
    rerender({ on: false });
    expect(StubIntersectionObserver.last().disconnected).toBe(true);
  });

  it("loads one page at a time: a second crossing while one loads does nothing", () => {
    const page = deferred();
    const load = vi.fn(() => page.promise);
    setup(true, load);
    place(sentinel, { top: 900, height: 1 });
    const io = StubIntersectionObserver.last();
    act(() => io.trigger([{ isIntersecting: true }]));
    act(() => io.trigger([{ isIntersecting: true }]));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("loads again after a page while the sentinel is still in view (the observer only fires on crossing)", async () => {
    const pages = [deferred(), deferred(), deferred()];
    let n = 0;
    const load = vi.fn(() => pages[n++]!.promise);
    place(sentinel, { top: 500, height: 1 });
    const { rerender } = setup(true, load);
    expect(load).toHaveBeenCalledTimes(1);
    // The list goes busy while the page loads, then idle again: still in view, so the next page comes.
    rerender({ on: false });
    await act(async () => pages[0]!.resolve());
    rerender({ on: true });
    expect(load).toHaveBeenCalledTimes(2);
    // Idle again before the page's promise settled: the newer check runs when it does.
    rerender({ on: false });
    rerender({ on: true });
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => pages[1]!.resolve());
    expect(load).toHaveBeenCalledTimes(3);
    // Out of view now: idle again loads nothing more.
    place(sentinel, { top: 3000, height: 1 });
    rerender({ on: false });
    await act(async () => pages[2]!.resolve());
    rerender({ on: true });
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("never repeats a load that settled without the list going busy (a no-op or an instant failure): no loop", async () => {
    const load = vi.fn(() => Promise.reject(new Error("boom")));
    place(sentinel, { top: 500, height: 1 });
    setup(true, load);
    await act(async () => {});
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a sentinel with no layout box (a hidden list) never loads", () => {
    const load = vi.fn(() => deferred().promise);
    place(sentinel, { top: 0, height: 0, width: 0 });
    setup(true, load);
    act(() => StubIntersectionObserver.last().trigger([{ isIntersecting: true }]));
    expect(load).not.toHaveBeenCalled();
  });

  it("follows a sentinel that mounts again (the list going empty and back) while on stays true", () => {
    const load = vi.fn(() => deferred().promise);
    const { result } = setup(true, load);
    const first = StubIntersectionObserver.last();
    act(() => result.current(null));
    expect(first.disconnected).toBe(true);
    const again = document.createElement("div");
    scroller.firstElementChild!.append(again);
    place(again, { top: 500, height: 1 });
    act(() => result.current(again));
    expect(StubIntersectionObserver.last().targets.has(again)).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does nothing where there is no IntersectionObserver (the button remains)", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const load = vi.fn(() => deferred().promise);
    place(sentinel, { top: 500, height: 1 });
    setup(true, load);
    expect(load).not.toHaveBeenCalled();
  });
});

describe("useBarHeightVar (UnsavedHost's bar and Scout's bulk bar)", () => {
  class StubResizeObserver {
    static last: StubResizeObserver | null = null;
    constructor(readonly cb: ResizeObserverCallback) {
      StubResizeObserver.last = this;
    }
    observe() {}
    disconnect() {}
    fire() {
      this.cb([], this as unknown as ResizeObserver);
    }
  }

  it("sets --ideas-bar-h on the drawer's element, follows the bar's height, and is 0px when the bar hides", () => {
    vi.stubGlobal("ResizeObserver", StubResizeObserver);
    const host = document.createElement("div");
    const bar = document.createElement("div");
    host.append(bar);
    document.body.append(host);
    let h = 52;
    Object.defineProperty(bar, "offsetHeight", { get: () => h });
    const { rerender, unmount } = renderHook(({ shown }) => useBarHeightVar("--ideas-bar-h", { current: bar }, shown, { current: host }), { initialProps: { shown: true } });
    expect(host.style.getPropertyValue("--ideas-bar-h")).toBe("52px");
    expect(document.documentElement.style.getPropertyValue("--ideas-bar-h")).toBe("");
    h = 120; // the reason field opened
    act(() => StubResizeObserver.last!.fire());
    expect(host.style.getPropertyValue("--ideas-bar-h")).toBe("120px");
    rerender({ shown: false });
    expect(host.style.getPropertyValue("--ideas-bar-h")).toBe("0px");
    rerender({ shown: true });
    expect(host.style.getPropertyValue("--ideas-bar-h")).toBe("120px");
    unmount();
    expect(host.style.getPropertyValue("--ideas-bar-h")).toBe("0px");
    host.remove();
  });

  it("without a target, sets the variable on :root (UnsavedHost's --unsaved-bar-h)", () => {
    vi.stubGlobal("ResizeObserver", StubResizeObserver);
    const bar = document.createElement("div");
    Object.defineProperty(bar, "offsetHeight", { get: () => 64 });
    const root = document.documentElement.style;
    const { rerender, unmount } = renderHook(({ shown }) => useBarHeightVar("--unsaved-bar-h", { current: bar }, shown), { initialProps: { shown: false } });
    expect(root.getPropertyValue("--unsaved-bar-h")).toBe("0px");
    rerender({ shown: true });
    expect(root.getPropertyValue("--unsaved-bar-h")).toBe("64px");
    unmount();
    expect(root.getPropertyValue("--unsaved-bar-h")).toBe("0px");
  });
});
