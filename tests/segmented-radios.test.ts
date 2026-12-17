import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SegmentedRadios } from "@/components/ui/segmented-radios";

const html = (props: { size?: "sm"; variant?: "accent" | "solid" } = {}) =>
  renderToStaticMarkup(createElement(SegmentedRadios<"a" | "b">, { label: "L", name: "n", value: "a", onChange: () => {}, options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], ...props }));

describe("SegmentedRadios", () => {
  it("makes the segments of both sizes 44 px tall on touch screens", () => {
    expect(html({ size: "sm" })).toContain("pointer-coarse:min-h-11");
    expect(html()).toContain("pointer-coarse:min-h-11");
  });

  it("keeps a small segment's label on one line (a toolbar row scrolls sideways instead)", () => {
    expect(html({ size: "sm" })).toContain("whitespace-nowrap");
  });

  it("sits on a page-grey track without a border", () => {
    const track = /<fieldset class="([^"]*)"/.exec(html())![1];
    expect(track).toContain("rounded-control bg-background p-1");
    expect(track).not.toContain("border");
  });

  it("shows the choice in white with an outline, or with ink when solid", () => {
    expect(html()).toContain("has-[:checked]:bg-card");
    expect(html()).toContain("has-[:checked]:ring-border");
    expect(html()).not.toContain("has-[:checked]:bg-primary");
    expect(html({ variant: "solid" })).toContain("has-[:checked]:bg-primary");
    expect(html({ variant: "solid" })).toContain("has-[:checked]:text-primary-foreground");
    expect(html({ variant: "solid" })).not.toContain("has-[:checked]:bg-card");
  });

  it("keeps the focus ring off the segment, so it shows on an ink one", () => {
    for (const variant of ["accent", "solid"] as const) expect(html({ variant })).toContain("has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background");
  });
});
