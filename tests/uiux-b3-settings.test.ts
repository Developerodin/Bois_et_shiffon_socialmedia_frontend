import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("settings copy", () => {
  it("no permission keys in the members empty state", () => {
    expect(read("components/settings/members-tab.tsx")).not.toContain("members.read");
  });
  it("no CLI commands in visible AI model copy", () => {
    expect(noComments(read("components/settings/ai-models-tab.tsx"))).not.toContain("npm run");
  });
});

/**
 * Settings redesign Phase 1a: the tabs on the frame. Layout inside a tab follows the tab's width (`@…/settings:`), not
 * the viewport. Dialog components are skipped: they render in a portal outside the tab's container, where only the
 * viewport can drive layout.
 */
const DIALOGS = ["InviteDialog", "SystemTokenDialog", "ShopifyDialog"];
/** The source without comments and without the bodies of the named dialog components (to the next top-level function). */
function layoutSource(file: string) {
  let src = noComments(read(file));
  for (const name of DIALOGS) {
    const at = src.search(new RegExp(`^(export )?function ${name}\\b`, "m"));
    if (at < 0) continue;
    const rest = src.slice(at + 1).search(/^(export )?(async )?function /m);
    src = src.slice(0, at) + (rest < 0 ? "" : src.slice(at + 1 + rest));
  }
  return src;
}
const VIEWPORT_LAYOUT = /\b(sm|md|lg):(flex|grid|block|hidden|items|justify|gap|col|row)/;
const FRAMED = {
  "components/settings/roles-tab.tsx": ["SettingsTab", "LoadedSection"],
  "components/settings/invitations-tab.tsx": ["SettingsTab", "LoadedSection"],
  "components/settings/languages-tab.tsx": ["SettingsTab", "LoadedSection"],
  "components/settings/time-zone-tab.tsx": ["SettingsTab"],
  // Phase 1b.
  "components/settings/members-tab.tsx": ["SettingsTab", "LoadedSection", "LiveNotice"],
  "components/settings/project-access-tab.tsx": ["SettingsTab", "LoadedSection", "LiveNotice"],
  "components/settings/connections-tab.tsx": ["SettingsTab", "LoadedSection", "Notice"],
} as const;

describe("settings tabs on the frame (Phases 1a and 1b)", () => {
  it.each(Object.entries(FRAMED))("%s renders the frame", (file, parts) => {
    const src = noComments(read(file));
    for (const part of parts) expect(src).toContain(`<${part}`);
  });
  it.each(Object.keys(FRAMED))("%s lays out by the tab's width, not the viewport", (file) => {
    expect(layoutSource(file)).not.toMatch(VIEWPORT_LAYOUT);
    // xl: only in Time & scheduling, whose two columns also need the docked assistant (documented there).
    if (!file.endsWith("time-zone-tab.tsx")) expect(layoutSource(file)).not.toMatch(/\bxl:/);
  });
  it("the dialog skip leaves the tab's own markup in", () => {
    const src = layoutSource("components/settings/invitations-tab.tsx");
    expect(src).toContain("export function InvitationsTab");
    expect(src).not.toContain("function InviteDialog");
  });
  it("Languages' heading is the card's, not a bold one of its own", () => {
    expect(noComments(read("components/settings/languages-tab.tsx"))).not.toContain("font-semibold");
  });
});
