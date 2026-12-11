// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { gsap } from "gsap/gsap-core";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsMetricCard } from "@/components/social/analytics/analytics-metric-card";

let reduce = false;
beforeEach(() => {
  reduce = false;
  window.matchMedia = vi.fn(() => ({ matches: reduce }) as MediaQueryList);
});
afterEach(cleanup);

const card = (value: number | null, format = (v: number) => `€${v}`) => h(AnalyticsMetricCard, { label: "Orders", value, format });
const rolls = () => gsap.globalTimeline.getChildren() as ReturnType<typeof gsap.to>[];
/** The real text (screen readers, layout) and the rolling copy over it, "" at rest. */
const read = (el: HTMLElement) => {
  const [real, copy] = el.querySelectorAll<HTMLElement>("dd > span > span");
  return { real: real!.textContent, seen: real!.style.opacity !== "0", copy: copy!.textContent };
};

describe("a rolling figure", () => {
  it("rolls up from 0 in whole numbers, with the real value in the page throughout, and ends on it", () => {
    const { container } = render(card(101));
    expect(read(container)).toEqual({ real: "€101", seen: false, copy: "€0" });
    rolls()[0]!.progress(0.3);
    expect(read(container).copy).toMatch(/^€[1-9]\d*$/);
    rolls()[0]!.progress(1);
    expect(read(container)).toEqual({ real: "€101", seen: true, copy: "" });
  });

  it("rolls from the old value to a new one, and not at all on a reload with the same value", () => {
    const { container, rerender } = render(card(100));
    rolls()[0]!.progress(1);
    rerender(card(100));
    expect(read(container)).toEqual({ real: "€100", seen: true, copy: "" });
    rerender(card(40));
    expect(read(container)).toEqual({ real: "€40", seen: false, copy: "€100" });
    rerender(card(70)); // before the last roll ended: only the newest one is left
    expect(rolls().filter((t) => t.isActive() || t.progress() < 1)).toHaveLength(1);
    rolls().at(-1)!.progress(1);
    expect(read(container)).toEqual({ real: "€70", seen: true, copy: "" });
  });

  it("doesn't roll under reduced motion, for 0 or for a missing value", () => {
    reduce = true;
    expect(read(render(card(100)).container)).toEqual({ real: "€100", seen: true, copy: "" });
    reduce = false;
    expect(read(render(card(0)).container)).toEqual({ real: "€0", seen: true, copy: "" });
    expect(render(card(null)).container.querySelector("dd")!.textContent).toBe("—");
  });
});
