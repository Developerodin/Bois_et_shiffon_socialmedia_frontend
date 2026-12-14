import { describe, expect, it } from "vitest";
import { COLLAPSE_SCRIPT, SIDEBAR_COLLAPSED_KEY, isCollapseShortcut } from "@/lib/sidebar-collapse";

const key = (over: Partial<Parameters<typeof isCollapseShortcut>[0]> = {}) => ({
  key: "b",
  ctrlKey: true,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  isComposing: false,
  defaultPrevented: false,
  target: null,
  ...over,
});
/** A stand-in for an element: `closest` answers whether it sits in a text field. */
const el = (editable: boolean) => ({ isContentEditable: false, closest: () => (editable ? {} : null) });

describe("isCollapseShortcut", () => {
  it("takes Ctrl+B, or Cmd+B on a Mac, either case, outside a text field", () => {
    expect(isCollapseShortcut(key())).toBe(true);
    expect(isCollapseShortcut(key({ ctrlKey: false, metaKey: true }))).toBe(true);
    expect(isCollapseShortcut(key({ ctrlKey: false, metaKey: true, key: "B" }))).toBe(true);
    expect(isCollapseShortcut(key({ key: "B" }))).toBe(true);
    expect(isCollapseShortcut(key({ target: el(false) }))).toBe(true);
  });
  it("ignores it while typing: inputs, text areas, selects and editable text", () => {
    expect(isCollapseShortcut(key({ target: el(true) }))).toBe(false);
    expect(isCollapseShortcut(key({ target: { isContentEditable: true, closest: () => null } }))).toBe(false);
    expect(isCollapseShortcut(key({ isComposing: true }))).toBe(false);
    expect(isCollapseShortcut(key({ ctrlKey: false, metaKey: true, target: el(true) }))).toBe(false);
    expect(isCollapseShortcut(key({ ctrlKey: false, metaKey: true, isComposing: true }))).toBe(false);
  });
  it("ignores other keys, other modifiers, and a key a page already handled", () => {
    expect(isCollapseShortcut(key({ key: "n" }))).toBe(false);
    expect(isCollapseShortcut(key({ ctrlKey: false }))).toBe(false);
    expect(isCollapseShortcut(key({ shiftKey: true }))).toBe(false);
    expect(isCollapseShortcut(key({ altKey: true }))).toBe(false);
    expect(isCollapseShortcut(key({ metaKey: true })), "Ctrl and Cmd together").toBe(false);
    expect(isCollapseShortcut(key({ ctrlKey: false, metaKey: true, shiftKey: true }))).toBe(false);
    expect(isCollapseShortcut(key({ defaultPrevented: true }))).toBe(false);
  });
});

describe("COLLAPSE_SCRIPT", () => {
  const run = (stored: string | null, blocked = false) => {
    const root = { dataset: {} as Record<string, string> };
    const storage = { getItem: (k: string) => { if (blocked) throw new Error("blocked"); return k === SIDEBAR_COLLAPSED_KEY ? stored : null; } };
    new Function("document", "localStorage", COLLAPSE_SCRIPT)({ documentElement: root }, storage);
    return root.dataset.sidebar;
  };
  it("marks the page collapsed before it paints when the browser remembers it", () => {
    expect(run("1")).toBe("collapsed");
  });
  it("marks a saved expanded choice too, so 1024-1279 px (collapsed by default) stays expanded", () => {
    expect(run("0")).toBe("expanded");
  });
  it("sets nothing with no choice saved, or storage blocked: the width decides (globals.css)", () => {
    expect(run(null)).toBeUndefined();
    expect(run("junk")).toBeUndefined();
    expect(run("1", true)).toBeUndefined();
  });
});

describe("COLLAPSE_SCRIPT_HASH", () => {
  it("is the sha256 of the script exactly as the layout inlines it, so the CSP lets it run", async () => {
    const { createHash } = await import("node:crypto");
    const { COLLAPSE_SCRIPT_HASH } = await import("@/lib/sidebar-collapse");
    expect(COLLAPSE_SCRIPT_HASH).toBe(`'sha256-${createHash("sha256").update(COLLAPSE_SCRIPT).digest("base64")}'`);
  });
  it("is allowed by the site's script-src", async () => {
    const { COLLAPSE_SCRIPT_HASH } = await import("@/lib/sidebar-collapse");
    const { contentSecurityPolicy } = await import("@/middleware");
    expect(contentSecurityPolicy("n").split("; ").find((d) => d.startsWith("script-src"))).toContain(COLLAPSE_SCRIPT_HASH);
  });
});
