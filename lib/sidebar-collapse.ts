import { useSyncExternalStore } from "react";

/**
 * The desktop sidebar's collapsed state (owner, 2026-12-14): remembered per browser in localStorage ("1" collapsed).
 * The look comes from `data-sidebar="collapsed"` on <html> (globals.css's `collapsed:` variant), which COLLAPSE_SCRIPT
 * sets before the page paints, so a collapsed sidebar never flashes open on load. React reads the same attribute, after
 * hydration, for what CSS can't do (aria-expanded, tooltips).
 *
 * Ceiling: per browser, not per person; one that should follow the person is a user setting.
 */
export const SIDEBAR_COLLAPSED_KEY = "nav.sidebarCollapsed";
const EVENT = "sidebar-collapse";

/** Inline in the shell before the sidebar: runs while the HTML parses, before first paint. Blocked storage: expanded. */
export const COLLAPSE_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(SIDEBAR_COLLAPSED_KEY)})==="1")document.documentElement.dataset.sidebar="collapsed"}catch(e){}`;

const read = () => document.documentElement.dataset.sidebar === "collapsed";
const subscribe = (on: () => void) => {
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
};

/** Whether the sidebar is collapsed: false on the server and while hydrating, then the page's own state. */
export const useSidebarCollapsed = () => useSyncExternalStore(subscribe, read, () => false);

export function setSidebarCollapsed(collapsed: boolean) {
  if (collapsed) document.documentElement.dataset.sidebar = "collapsed";
  else delete document.documentElement.dataset.sidebar;
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // blocked or full storage: collapsed for this visit only
  }
  window.dispatchEvent(new Event(EVENT));
}

type Target = { isContentEditable?: boolean; closest?: (selector: string) => unknown } | null;

/**
 * Ctrl+B, and only Ctrl (not Cmd, Alt or Shift). Not while typing: in a field Ctrl+B is the text's own (bold in an
 * editor), so it is left alone there. Nothing else in the app binds Ctrl+B (checked 2026-12-14).
 */
export function isCollapseShortcut(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; isComposing?: boolean; defaultPrevented?: boolean; target: Target | EventTarget }) {
  if (e.defaultPrevented || e.isComposing || !e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
  if (e.key !== "b" && e.key !== "B") return false;
  const t = e.target as Target;
  return !(t?.isContentEditable || t?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])"));
}
