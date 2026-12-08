const CONTROL = "button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href]";

/** The first enabled control in the rows after `row`, else in the rows before it (nearest first). */
function neighbourControl(row: Element): HTMLElement | null {
  for (const step of ["nextElementSibling", "previousElementSibling"] as const) {
    for (let r = row[step]; r; r = r[step]) {
      const c = r.querySelector<HTMLElement>(CONTROL);
      if (c) return c;
    }
  }
  return null;
}

/**
 * Call when a dialog opens; call the result once it has closed. Radix puts focus back on the opener by itself, but
 * a reload behind the dialog can replace that button, so fall back to the tab panel rather than leave focus on the page.
 * After a confirmed removal, call it with `{ removed: headingId }` straight away, while the opener's row (a `tr` or
 * `li`) is still there: focus then goes to the next row's first enabled control (else the previous row's), else to the
 * heading `headingId` (made focusable with tabindex -1). Those exist on every page that shows the list (Settings and
 * /connections alike), unlike the tab panel.
 */
export function rememberFocus(fallbackId: string) {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  return (outcome?: { removed: string }) => {
    if (outcome) {
      const row = opener?.closest("tr, li");
      const target = (row && neighbourControl(row)) ?? document.getElementById(outcome.removed);
      return setTimeout(() => {
        if (!target?.isConnected) return;
        if (target.tabIndex < 0 && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus();
      }, 50);
    }
    return setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      (opener?.isConnected ? opener : document.getElementById(fallbackId))?.focus();
    }, 50);
  };
}
