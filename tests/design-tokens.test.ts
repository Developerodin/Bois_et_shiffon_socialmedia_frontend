import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { beforeAll, describe, expect, it } from "vitest";

const file = path.join(process.cwd(), "app/globals.css");
const source = fs.readFileSync(file, "utf8");
let built = "";
/** The declarations Tailwind builds for one class. */
const rule = (cls: string) => new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`).exec(built)?.[1].replace(/\s+/g, " ").trim() ?? "";

beforeAll(async () => {
  const classes = ["rounded-card", "rounded-control", "rounded-inset", "rounded-badge", "rounded-xl", "rounded-2xl", "text-page", "text-feature", "text-card-title", "text-body", "text-label-strong", "text-meta", "text-section"];
  const css = `${source}\n@source inline("${classes.join(" ")}");`;
  built = (await postcss([tailwind({ optimize: false })]).process(css, { from: file })).css;
}, 60_000);

describe("radius tokens", () => {
  it("has the four radii, and rounded-xl is the inner box's", () => {
    for (const [name, px] of [["card", 24], ["control", 16], ["inset", 12], ["badge", 8]]) {
      expect(source).toContain(`--radius-${name}: ${px}px;`);
      expect(rule(`rounded-${name}`)).toBe(`border-radius: var(--radius-${name});`);
    }
    expect(source).toContain("--radius-xl: var(--radius-inset);");
    expect(rule("rounded-xl")).toBe("border-radius: var(--radius-inset);");
  });
});

describe("type tokens", () => {
  it.each([
    ["page", "1.5rem", "1.875rem", 600],
    ["feature", "1.25rem", "1.625rem", 600],
    ["card-title", "1rem", "1.375rem", 600],
    ["body", "0.875rem", "1.3125rem", 400],
    ["label-strong", "0.875rem", "1.25rem", 600],
    ["meta", "0.75rem", "1.125rem", 400],
    ["section", "0.75rem", "1.125rem", 600],
  ])("text-%s sets its size, line and weight", (name, size, line, weight) => {
    expect(rule(`text-${name}`)).toBe(`font-size: ${size}; line-height: var(--tw-leading, ${line}); font-weight: var(--tw-font-weight, ${weight});`);
  });
});
