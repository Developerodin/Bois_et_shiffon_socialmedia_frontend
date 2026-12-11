// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Entrance } from "@/components/data/entrance";

type Seen = (entries: object[], o: object) => void;
/** The "a tenth of the way up" observer (the first made for a box): the test says what it sees. */
let observers: { seen: Seen; els: Set<Element>; root: null }[] = [];
let reduce = false;
beforeEach(() => {
  observers = [];
  reduce = false;
  window.matchMedia = vi.fn(() => ({ matches: reduce }) as MediaQueryList);
  Element.prototype.getAnimations = () => [];
  vi.stubGlobal("IntersectionObserver", class {
    els = new Set<Element>();
    root = null;
    constructor(public seen: Seen) { observers.push(this); }
    observe(el: Element) { this.els.add(el); }
    unobserve(el: Element) { this.els.delete(el); }
    disconnect() { this.els.clear(); }
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const page = (...ids: string[]) => h(Entrance, null, ids.map((id) => h("section", { key: id, id, "data-card": "" }, id)));
const state = (id: string) => document.getElementById(id)!.dataset.enter;
const reach = (id: string, bottom = 500) => observers[0]!.seen([{ target: document.getElementById(id)!, isIntersecting: true, boundingClientRect: { bottom } }], observers[0]!);

describe("a report's arrival", () => {
  it("waits for each card to be reached, plays it once and leaves nothing on it", async () => {
    const { rerender } = render(page("a", "b"));
    expect([state("a"), state("b")]).toEqual(["wait", "wait"]);
    const entered = vi.fn();
    document.getElementById("a")!.addEventListener("enter", entered);
    reach("a");
    expect([state("a"), state("b")]).toEqual(["in", "wait"]);
    await vi.waitFor(() => expect(state("a")).toBeUndefined());
    expect(document.getElementById("a")!.getAttribute("style")).toBeFalsy();
    rerender(page("a", "b")); // a reload
    await Promise.resolve();
    expect(state("a")).toBeUndefined();
    expect(entered).toHaveBeenCalledTimes(1);
  });

  it("shows a card that was jumped past, without playing it", () => {
    render(page("a"));
    const entered = vi.fn();
    document.getElementById("a")!.addEventListener("enter", entered);
    reach("a", -40);
    expect(state("a")).toBeUndefined();
    expect(entered).not.toHaveBeenCalled();
  });

  it("takes in a card that comes later, and plays again when the report is shown again", async () => {
    const { rerender, unmount } = render(page("a"));
    rerender(page("a", "late"));
    await vi.waitFor(() => expect(state("late")).toBe("wait"));
    unmount();
    render(page("a"));
    expect(state("a")).toBe("wait");
  });

  it("hides nothing under reduced motion, or in a browser that can't watch the scroll", () => {
    reduce = true;
    render(page("a"));
    expect(state("a")).toBeUndefined();
    reduce = false;
    vi.stubGlobal("IntersectionObserver", undefined);
    render(page("b"));
    expect(state("b")).toBeUndefined();
  });
});
