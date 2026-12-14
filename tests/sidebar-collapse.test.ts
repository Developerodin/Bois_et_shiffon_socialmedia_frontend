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
  it("takes Ctrl+B, either case, outside a text field", () => {
    expect(isCollapseShortcut(key())).toBe(true);
    expect(isCollapseShortcut(key({ key: "B" }))).toBe(true);
    expect(isCollapseShortcut(key({ target: el(false) }))).toBe(true);
  });
  it("ignores it while typing: inputs, text areas, selects and editable text", () => {
    expect(isCollapseShortcut(key({ target: el(true) }))).toBe(false);
    expect(isCollapseShortcut(key({ target: { isContentEditable: true, closest: () => null } }))).toBe(false);
    expect(isCollapseShortcut(key({ isComposing: true }))).toBe(false);
  });
  it("ignores other keys, other modifiers, and a key a page already handled", () => {
    expect(isCollapseShortcut(key({ key: "n" }))).toBe(false);
    expect(isCollapseShortcut(key({ ctrlKey: false }))).toBe(false);
    expect(isCollapseShortcut(key({ shiftKey: true }))).toBe(false);
    expect(isCollapseShortcut(key({ altKey: true }))).toBe(false);
    expect(isCollapseShortcut(key({ metaKey: true }))).toBe(false);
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
  it("leaves it expanded otherwise, or when storage is blocked", () => {
    expect(run(null)).toBeUndefined();
    expect(run("0")).toBeUndefined();
    expect(run("1", true)).toBeUndefined();
  });
});
