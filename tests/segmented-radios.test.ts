import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SegmentedRadios } from "@/components/ui/segmented-radios";

const html = (size?: "sm") =>
  renderToStaticMarkup(createElement(SegmentedRadios<"a" | "b">, { label: "L", name: "n", value: "a", onChange: () => {}, options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], size }));

describe("SegmentedRadios", () => {
  it("makes the small pills 44 px tall on touch screens, and leaves the default size alone", () => {
    expect(html("sm")).toContain("pointer-coarse:min-h-11");
    expect(html()).not.toContain("pointer-coarse:min-h-11");
  });

  it("keeps a small pill's label on one line (a toolbar row scrolls sideways instead)", () => {
    expect(html("sm")).toContain("whitespace-nowrap");
  });
});
