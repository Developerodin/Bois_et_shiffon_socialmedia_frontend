import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PillTabs } from "@/components/ui/pill-tabs";

const tabs = [
  { key: "members", label: "Members" },
  { key: "roles", label: "Roles" },
  { key: "invitations", label: "Invitations" },
] as const;
const render = (current: (typeof tabs)[number]["key"]) =>
  renderToStaticMarkup(createElement(PillTabs<(typeof tabs)[number]["key"]>, { tabs, current, onPick: () => {}, idPrefix: "settings", label: "Workspace settings" }));
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]);

describe("PillTabs", () => {
  it("is a named tablist whose tabs point at their panels", () => {
    const html = render("roles");
    expect(html).toMatch(/<div[^>]*role="tablist"[^>]*aria-label="Workspace settings"/);
    for (const t of tabs) {
      expect(html).toContain(`id="settings-tab-${t.key}"`);
      expect(html).toContain(`aria-controls="settings-panel-${t.key}"`);
    }
  });

  it("selects only the current tab and gives only it tabIndex 0", () => {
    const tags = buttons(render("roles"));
    expect(tags).toHaveLength(3);
    expect(tags.filter((b) => b.includes('aria-selected="true"'))).toEqual([expect.stringContaining('id="settings-tab-roles"')]);
    expect(tags.filter((b) => b.includes('tabindex="0"'))).toEqual([expect.stringContaining('id="settings-tab-roles"')]);
    expect(tags.filter((b) => b.includes('tabindex="-1"'))).toHaveLength(2);
  });

  it("has a hidden sentinel at each end for the edge fade, and no fade before it has measured", () => {
    const html = render("members");
    expect(html).toMatch(/^<div[^>]*><span aria-hidden="true" class="slide-indicator [^>]*><\/span><span aria-hidden="true" data-edge="start"[^>]*><\/span><button/);
    expect(html).toMatch(/<\/button><span aria-hidden="true" data-edge="end"[^>]*><\/span><\/div>$/);
    expect(html).not.toContain("mask-image");
  });

  it("sits on a page-grey track; the chosen tab is white with an outline, and a tab is 44 px tall on touch screens", () => {
    const html = render("roles");
    const strip = /^<div[^>]*class="([^"]*)"/.exec(html)![1];
    expect(strip).toContain("rounded-control bg-background p-1");
    expect(strip).not.toContain("border");
    const tags = buttons(html);
    expect(tags.filter((b) => b.includes("bg-card ring-1 ring-inset ring-border"))).toEqual([expect.stringContaining('id="settings-tab-roles"')]);
    for (const b of tags) expect(b).toContain("pointer-coarse:min-h-11");
  });

  it("scrolls the strip itself, never the page", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "components/ui/pill-tabs.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(src).not.toContain("scrollIntoView");
    expect(src).toContain("scrollLeft");
  });
});
