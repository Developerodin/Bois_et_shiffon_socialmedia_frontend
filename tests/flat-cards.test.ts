import fs from "node:fs";
import path from "node:path";
import { Inbox } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PhotoGrid } from "@/components/library/photo-grid";
import { EmptyState } from "@/components/ui/empty-state";

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");

describe("shadows only on what floats", () => {
  it("an Overview panel is flat", () => {
    expect(read("components/workspace/panel-layout.tsx")).not.toMatch(/shadow-(sm|md|lg)/);
  });
  it("the assistant has one only while it lies over the page", () => {
    const card = /className=\{cn\("([^"]*rounded-card[^"]*)", dockCss && !expanded && "([^"]*)"/.exec(read("components/shell/assistant-panel.tsx"))!;
    expect(card[1]).toContain("shadow-sm");
    expect(card[2]).toContain("xl:shadow-none");
  });
  it("an empty state's card is flat", () => {
    expect(renderToStaticMarkup(createElement(EmptyState, { icon: Inbox, title: "T", description: "D", variant: "card" }))).not.toContain("shadow");
  });
});

describe("photo library", () => {
  it("has no box around its empty state", () => {
    const out = renderToStaticMarkup(createElement(PhotoGrid, { mode: "browse", photos: [], label: "Uploads", empty: { title: "No uploads yet", body: "Add photos." }, busyKey: null }));
    expect(out).toContain("No uploads yet");
    expect(out).not.toMatch(/border|rounded-/);
  });
});
