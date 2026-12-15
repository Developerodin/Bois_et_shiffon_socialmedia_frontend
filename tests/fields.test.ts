import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { selectClass } from "@/components/settings/shared";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

describe("fields", () => {
  it.each([
    ["Input", renderToStaticMarkup(createElement(Input))],
    ["Textarea", renderToStaticMarkup(createElement(Textarea))],
    ["a select", selectClass],
  ])("%s has the control corner and edge, and no shadow", (_, out) => {
    expect(out).toContain("rounded-control border border-control");
    expect(out).not.toContain("shadow");
  });
  it("an Input and a select are as tall as a Button on touch screens", () => {
    expect(renderToStaticMarkup(createElement(Input))).toContain("pointer-coarse:min-h-11");
    expect(selectClass).toContain("pointer-coarse:min-h-11");
  });
  it("the post editor's fields have the same edge", () => {
    expect(/\.post-fields :where\([^{]*\) \{\s*border-color: ([^;]+);/.exec(fs.readFileSync(path.join(process.cwd(), "app/globals.css"), "utf8"))?.[1]).toBe("var(--control)");
  });
});
