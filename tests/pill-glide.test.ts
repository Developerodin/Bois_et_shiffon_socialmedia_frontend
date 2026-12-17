// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SegmentedRadios } from "@/components/ui/segmented-radios";
import { useIndicator } from "@/components/ui/use-indicator";

/** jsdom lays nothing out: each label or button is 10 px per character wide, side by side; `hidden` gives every one size 0. */
let hidden = false;
let resize = new Set<() => void>();
const width = (el: Element) => (hidden || !el.isConnected ? 0 : el.textContent!.length * 10);
const size = (name: "offsetWidth" | "offsetHeight" | "offsetLeft", get: (el: Element) => number) =>
  vi.spyOn(HTMLElement.prototype, name, "get").mockImplementation(function (this: HTMLElement) {
    return get(this);
  });
const measured = () => {
  size("offsetWidth", width);
  size("offsetHeight", (el) => (width(el) ? 20 : 0));
  size("offsetLeft", (el) => [...el.parentElement!.querySelectorAll("label, button")].filter((o) => o.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).reduce((x, o) => x + width(o), 0));
};

beforeEach(() => {
  hidden = false;
  resize = new Set();
  vi.stubGlobal("ResizeObserver", class {
    constructor(private cb: () => void) {}
    observe() {
      resize.add(this.cb);
    }
    disconnect() {
      resize.delete(this.cb);
    }
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Props = { value: string; count?: number; variant?: "accent" | "solid"; onChange?: (v: string) => void };
const group = ({ value, count = 3, variant, onChange = () => {} }: Props) =>
  h(SegmentedRadios<string>, { label: "Show", name: "show", value, variant, onChange, options: [{ value: "all", label: "All", count }, { value: "pending", label: "Pending" }] });
const pill = (root: Element) => root.querySelector<HTMLElement>(".slide-indicator")!;
const look = (root: Element) => {
  const { opacity, width, height, transform, transition } = pill(root).style;
  return { opacity, width, height, transform, transition };
};
const resized = () => act(() => resize.forEach((f) => f()));

describe("SegmentedRadios' gliding pill", () => {
  it("is first placed on the checked option without a slide, and that option stops drawing its own", () => {
    measured();
    const { container } = render(group({ value: "pending" }));
    expect(look(container)).toMatchObject({ opacity: "1", width: "70px", height: "20px", transform: "translate(70px)" });
    expect(container.querySelector("label")!.className).not.toContain("has-[:checked]:bg-card");
  });

  it("slides to a value changed from outside, and follows a count that widens it", () => {
    measured();
    const { container, rerender } = render(group({ value: "pending" }));
    rerender(group({ value: "all" }));
    expect(look(container)).toMatchObject({ width: "70px", transform: "translate(0px)", transition: "" });
    rerender(group({ value: "all", count: 12 }));
    resized();
    expect(pill(container).style.width).toBe("80px");
  });

  it("is off while the group is hidden or no option matches, and then lands without a slide", () => {
    measured();
    hidden = true;
    const { container, rerender } = render(group({ value: "pending" }));
    expect(pill(container).style.opacity).toBe("0");
    expect(container.querySelector("label")!.className).toContain("has-[:checked]:bg-card");
    hidden = false;
    resized();
    expect(look(container)).toMatchObject({ opacity: "1", transform: "translate(70px)", transition: "none" });
    rerender(group({ value: "gone" }));
    expect(look(container)).toMatchObject({ opacity: "0", transition: "none" });
  });

  it("without measurement the checked option draws the pill, and a click still picks", () => {
    const onChange = vi.fn();
    for (const [variant, own] of [["accent", "has-[:checked]:bg-card"], ["solid", "has-[:checked]:bg-primary"]] as const) {
      const { container } = render(group({ value: "all", variant, onChange }));
      expect(pill(container).style.opacity).toBe("0");
      expect(container.querySelector("label")!.className).toContain(own);
      fireEvent.click(screen.getByRole("radio", { name: "Pending" }));
      expect(onChange).toHaveBeenLastCalledWith("pending");
      cleanup();
    }
  });
});

describe("useIndicator", () => {
  // The calendar's view switch: Track has a layout of its own, so the same switch is drawn anew there.
  function Views({ view }: { view: string }) {
    const { ref, style } = useIndicator<HTMLDivElement>(view, "box");
    const tabs = h("div", { ref }, h("span", { className: "slide-indicator", style }), ...["list", "track"].map((v) => h("button", { key: v, "aria-selected": v === view }, v)));
    return view === "track" ? h("section", null, tabs) : tabs;
  }

  it("slides on in a container drawn anew, which the old one's last resize leaves alone", () => {
    measured();
    const { container, rerender } = render(h(Views, { view: "list" }));
    rerender(h(Views, { view: "track" }));
    resized();
    expect(look(container)).toMatchObject({ opacity: "1", width: "50px", transform: "translate(40px)", transition: "" });
  });
});
