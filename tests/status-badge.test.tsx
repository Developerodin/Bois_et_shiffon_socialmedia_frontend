import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "@/components/ui/status-badge";
import { QualityCheck } from "@/components/workspace/quality-check";
import { TONE_CLASS } from "@/lib/status";

const classes = (html: string) => /class="([^"]*)"/.exec(html)![1].split(" ");
const badge = (props: Omit<ComponentProps<typeof StatusBadge>, "children">) => renderToStaticMarkup(<StatusBadge {...props}>Approved</StatusBadge>);

describe("StatusBadge", () => {
  it("is a borderless 8 px badge, tinted by its tone, at weight 500", () => {
    const c = classes(badge({ tone: "good" }));
    expect(c).toEqual(expect.arrayContaining(["rounded-badge", "text-meta", "font-medium", "bg-success/10", "text-success-ink"]));
    expect(c).not.toContain("border");
    expect(c).not.toContain("rounded-full");
  });
  it("keeps the hairline when quiet", () => {
    expect(classes(badge({ tone: "good", quiet: true }))).toEqual(expect.arrayContaining(["rounded-badge", "border", "border-border"]));
  });
  it("leaves the tone classes as they were: other boxes use them with their own border", () => {
    expect(TONE_CLASS).toEqual({
      good: "border-success/40 bg-success/10 text-success-ink",
      warn: "border-warning/40 bg-warning/10 text-warning-ink",
      bad: "border-destructive/40 bg-destructive/10 text-destructive",
      info: "border-status-info/40 bg-status-info/10 text-status-info",
      muted: "border-border bg-muted text-muted-foreground",
    });
  });
  it("is what a quality check shows its result in", () => {
    const html = renderToStaticMarkup(<QualityCheck check={{ overall: "WARN", results: [] }} />);
    expect(html).toContain(renderToStaticMarkup(<StatusBadge tone="warn">Passed with notes</StatusBadge>));
  });
});
