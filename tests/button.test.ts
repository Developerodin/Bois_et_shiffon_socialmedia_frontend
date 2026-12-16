import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");

describe("Button", () => {
  it.each(["default", "sm", "md", "lg", "icon"] as const)("%s has the control corner and is 44 px tall on touch screens", (size) => {
    const c = cn(buttonVariants({ size }));
    expect(c).toContain("rounded-control");
    expect(c).toContain("pointer-coarse:min-h-11");
  });
  it("is 36 by default, 44 and 48 px for md and lg", () => {
    expect(buttonVariants()).toMatch(/\bh-9 px-4\b/);
    expect(buttonVariants({ size: "md" })).toMatch(/\bh-11 px-5\b/);
    expect(buttonVariants({ size: "lg" })).toMatch(/\bh-12 px-6\b/);
  });
  it.each(["default", "destructive", "secondary"] as const)("%s is flat", (variant) => {
    expect(buttonVariants({ variant })).not.toContain("shadow");
  });
  it("outline: a flat white button with the --control edge", () => {
    const c = buttonVariants({ variant: "outline" });
    expect(c).toContain("border border-control bg-card");
    expect(c).not.toContain("shadow");
  });
});

describe("the --control edge", () => {
  const css = read("app/globals.css");
  const hex = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)![1];
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [lum(hex(a)), lum(hex(b))].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  it.each(["card", "background", "muted"])("is at least 3:1 on %s", (on) => {
    expect(ratio("control", on)).toBeGreaterThanOrEqual(3);
  });
});
