import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Input } from "@/components/ui/input";

describe("date inputs keep a four-digit year", () => {
  it("gives date and datetime-local a far-off max when the field sets none", () => {
    expect(renderToStaticMarkup(createElement(Input, { type: "date" }))).toContain('max="2100-12-31"');
    expect(renderToStaticMarkup(createElement(Input, { type: "datetime-local" }))).toContain('max="2100-12-31T23:59"');
  });
  it("keeps a field's own max, and leaves other inputs alone", () => {
    expect(renderToStaticMarkup(createElement(Input, { type: "date", max: "2026-12-31" }))).toContain('max="2026-12-31"');
    expect(renderToStaticMarkup(createElement(Input, { type: "text" }))).not.toContain("max=");
  });
});
