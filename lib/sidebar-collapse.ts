/**
 * The docked sidebar's collapsed state (owner, 2026-12-14): remembered per browser in localStorage ("1" collapsed, "0"
 * expanded). With no choice saved the width decides: collapsed at 1024-1279 px, expanded from 1280 (COLLAPSED_BY_DEFAULT).
 * The look comes from `data-sidebar="collapsed" | "expanded"` on <html>, or its absence and the width (globals.css's
 * `collapsed:` variant), which COLLAPSE_SCRIPT sets before the page paints, so the sidebar never flashes on load. React reads the same attribute, after
 * hydration, for what CSS can't do (aria-expanded, tooltips): the sidebar's useSidebarCollapsed. No React here: the root
 * layout (a server component) reads COLLAPSE_SCRIPT.
 *
 * Ceiling: per browser, not per person; one that should follow the person is a user setting.
 */
export const SIDEBAR_COLLAPSED_KEY = "nav.sidebarCollapsed";
/** Dispatched on window when the state changes, so every reader updates. */
export const SIDEBAR_COLLAPSE_EVENT = "sidebar-collapse";

/** Where the sidebar is collapsed while no choice is saved (below xl); keep in step with globals.css's `collapsed:`. */
export const COLLAPSED_BY_DEFAULT = "(max-width: 1279.98px)";

/** Inline in the root layout's <head>: runs while the HTML parses, before first paint. Blocked storage: the width decides. */
export const COLLAPSE_SCRIPT = `try{var v=localStorage.getItem(${JSON.stringify(SIDEBAR_COLLAPSED_KEY)});if(v==="1"||v==="0")document.documentElement.dataset.sidebar=v==="1"?"collapsed":"expanded"}catch(e){}`;
/**
 * The script's CSP source (middleware.ts's script-src): an inline script without the request's nonce runs only by its
 * hash. Precomputed, as middleware runs on the edge; tests/sidebar-collapse.test.ts recomputes it, so a change to the
 * script that forgets this fails there.
 */
export const COLLAPSE_SCRIPT_HASH = "'sha256-oD+zbm7GRiliwdW5pGW/vGGEjdp49+QN54UnITT8Ghg='";

type Target = { isContentEditable?: boolean; closest?: (selector: string) => unknown } | null;

/**
 * Ctrl+B, or Cmd+B on a Mac (one of the two, no Alt or Shift). Not while typing: in a field the key is the text's own
 * (bold in an editor), so it is left alone there. Nothing else in the app binds Ctrl+B or Cmd+B (checked 2026-12-14).
 */
export function isCollapseShortcut(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; isComposing?: boolean; defaultPrevented?: boolean; target: Target | EventTarget }) {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey === e.metaKey || e.altKey || e.shiftKey) return false;
  if (e.key !== "b" && e.key !== "B") return false;
  const t = e.target as Target;
  return !(t?.isContentEditable || t?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])"));
}
