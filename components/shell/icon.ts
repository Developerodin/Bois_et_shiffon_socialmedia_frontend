/** One stroke width for every icon in the shell (sidebar, business picker, account menu). */
export const SHELL_STROKE = 1.75;

/** The shared look of a toolbar button or link in the shell (top bar, credits chip, sidebar). */
export const tool =
  "flex h-11 items-center gap-2 rounded-2xl px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-px";

/** A row of a sidebar (links and the Collapse button); each caller adds its height and padding. */
export const navRow =
  "flex items-center gap-3 rounded-2xl text-sm transition-colors active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The open page's row: the page's own grey and a card's faint outline (owner 2026-12-15). Hover is the same grey, half as strong. */
export const navRowOn = "bg-background ring-1 ring-inset ring-card-line";
export const navRowOff = "hover:bg-background/60";
