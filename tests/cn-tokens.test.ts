import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

/** tailwind-merge knows the type and radius tokens of globals.css, so it never takes a size for a colour. */
describe("cn with the design tokens", () => {
  it("keeps a type size beside a text colour", () => {
    expect(cn("text-body text-muted-foreground")).toBe("text-body text-muted-foreground");
    expect(cn("text-meta", "text-muted-foreground")).toBe("text-meta text-muted-foreground");
    expect(cn("text-label-strong text-foreground")).toBe("text-label-strong text-foreground");
    for (const t of ["page", "feature", "card-title", "section"]) expect(cn(`text-${t} text-foreground`)).toBe(`text-${t} text-foreground`);
  });
  it("lets the last size win, named or not", () => {
    expect(cn("text-sm", "text-body")).toBe("text-body");
    expect(cn("text-card-title", "text-lg")).toBe("text-lg");
  });
  it("lets the last radius win, named or not", () => {
    expect(cn("rounded-control", "rounded-full")).toBe("rounded-full");
    expect(cn("rounded-card rounded-inset")).toBe("rounded-inset");
    expect(cn("rounded-2xl", "rounded-card")).toBe("rounded-card");
    expect(cn("rounded-badge", "rounded-none")).toBe("rounded-none");
  });
});
