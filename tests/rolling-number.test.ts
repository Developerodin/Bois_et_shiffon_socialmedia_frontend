// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { gsap } from "gsap/gsap-core";
import { createElement as h } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { figureIn, loadRoll } from "@/components/data/rolling-number";
import { AnalyticsMetricCard } from "@/components/social/analytics/analytics-metric-card";

let reduce = false;
beforeAll(async () => {
  loadRoll();
  await import("gsap/gsap-core");
});
beforeEach(() => {
  reduce = false;
  window.matchMedia = vi.fn(() => ({ matches: reduce }) as MediaQueryList);
});
afterEach(cleanup);

const card = (value: number | null, format = (v: number) => `€${v}`) => h(AnalyticsMetricCard, { label: "Orders", value, format });
const rolls = () => gsap.globalTimeline.getChildren() as ReturnType<typeof gsap.to>[];
/** What Entrance tells a card that has come into view. */
const enter = (el: HTMLElement) => el.querySelector("[data-card]")!.dispatchEvent(new CustomEvent("enter", { detail: 0 }));
/** The real text (screen readers, layout) and the rolling copy over it, "" at rest. */
const read = (el: HTMLElement) => {
  const [real, copy] = el.querySelectorAll<HTMLElement>("dd > span > span");
  return { real: real!.textContent, seen: real!.style.opacity !== "0", copy: copy!.textContent };
};

describe("a rolling figure", () => {
  it("waits for its card, then rolls up from 0 in whole numbers, with the real value in the page throughout, and ends on it", () => {
    const { container } = render(card(101));
    expect(read(container)).toEqual({ real: "€101", seen: true, copy: "" });
    enter(container);
    expect(read(container)).toEqual({ real: "€101", seen: false, copy: "€0" });
    rolls()[0]!.progress(0.3);
    expect(read(container).copy).toMatch(/^€[1-9]\d*$/);
    rolls()[0]!.progress(1);
    expect(read(container)).toEqual({ real: "€101", seen: true, copy: "" });
  });

  it("rolls from the old value to a new one, and not at all on a reload with the same value", () => {
    const { container, rerender } = render(card(100));
    enter(container);
    rolls()[0]!.progress(1);
    rerender(card(100));
    expect(read(container)).toEqual({ real: "€100", seen: true, copy: "" });
    rerender(card(140));
    expect(read(container)).toEqual({ real: "€140", seen: false, copy: "€100" });
    rerender(card(170)); // before the last roll ended: only the newest one is left
    expect(rolls().filter((t) => t.isActive() || t.progress() < 1)).toHaveLength(1);
    rolls().at(-1)!.progress(1);
    expect(read(container)).toEqual({ real: "€170", seen: true, copy: "" });
  });

  it("rolls later changes of a figure that came after its card had arrived, and none outside a report", () => {
    const at = (value: number | null, report = true) => h("div", report ? { "data-entrance": "" } : null, card(value));
    const { container, rerender } = render(at(null));
    rerender(at(10));
    expect(read(container)).toEqual({ real: "€10", seen: true, copy: "" });
    rerender(at(20));
    expect(read(container)).toEqual({ real: "€20", seen: false, copy: "€10" });
    const elsewhere = render(at(10, false));
    elsewhere.rerender(at(20, false));
    expect(read(elsewhere.container)).toEqual({ real: "€20", seen: true, copy: "" });
  });

  it("doesn't roll from a loss to a gain", () => {
    const format = (v: number) => `${v < 0 ? "-" : ""}€${Math.abs(v)}`;
    const { container, rerender } = render(card(-5, format));
    enter(container);
    expect(read(container).copy).toBe("-€0");
    rolls().at(-1)!.progress(1);
    rerender(card(30, format));
    expect(read(container)).toEqual({ real: "€30", seen: true, copy: "" });
  });

  it("leaves nothing running when the page is left half way", () => {
    const { container, unmount } = render(card(100));
    enter(container);
    rolls()[0]!.progress(0.4);
    unmount();
    expect(rolls().filter((t) => t.isActive() || t.progress() < 1)).toHaveLength(0);
  });

  it("doesn't roll under reduced motion, for 0 or for a missing value", () => {
    reduce = true;
    const still = render(card(100)).container;
    enter(still);
    expect(read(still)).toEqual({ real: "€100", seen: true, copy: "" });
    reduce = false;
    const zero = render(card(0)).container;
    enter(zero);
    expect(read(zero)).toEqual({ real: "€0", seen: true, copy: "" });
    expect(render(card(null)).container.querySelector("dd")!.textContent).toBe("—");
  });
});

describe("the number in a written figure", () => {
  it.each([
    ["€14,410", 14410, 1234.4, "€1,234"],
    ["€1,110.35", 1110.35, 7.5, "€7.50"],
    ["1.234,50 €", 1234.5, 0.05, "0,05 €"],
    ["12 345 in all", 12345, 345, "345 in all"],
    ["₹12,34,567", 1234567, 234567, "₹2,34,567"],
    ["58.4%", 58.4, 6.25, "6.3%"],
    ["3.20×", 3.2, 0, "0.00×"],
    ["1.2M", 1.2, 0.4, "0.4M"],
    ["9.6 overall, 1 is best", 9.6, 4, "4.0 overall, 1 is best"],
    ["40", 40, 1250, "1250"],
  ])("%s", (text, value, at, then) => {
    const figure = figureIn(text)!;
    expect(figure.value).toBe(value);
    expect(figure.write(value)).toBe(text);
    expect(figure.write(at)).toBe(then);
  });

  it("is none in a dash or words", () => {
    expect(figureIn("—")).toBeNull();
    expect(figureIn("Too few")).toBeNull();
  });
});
