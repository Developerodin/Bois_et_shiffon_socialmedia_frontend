"use client";

import { cn } from "@/lib/utils";

export type ResponsiveTableStep = "@md" | "@2xl" | "@3xl" | "@4xl" | "@5xl";
// Literal class names, so Tailwind sees them: [table shown, cards hidden] from the step up.
const ROOM: Record<ResponsiveTableStep, [string, string]> = {
  "@md": ["@md:block", "@md:hidden"],
  "@2xl": ["@2xl:block", "@2xl:hidden"],
  "@3xl": ["@3xl:block", "@3xl:hidden"],
  "@4xl": ["@4xl:block", "@4xl:hidden"],
  "@5xl": ["@5xl:block", "@5xl:hidden"],
};
const SETTINGS_ROOM: Record<ResponsiveTableStep, [string, string]> = {
  "@md": ["@md/settings:block", "@md/settings:hidden"],
  "@2xl": ["@2xl/settings:block", "@2xl/settings:hidden"],
  "@3xl": ["@3xl/settings:block", "@3xl/settings:hidden"],
  "@4xl": ["@4xl/settings:block", "@4xl/settings:hidden"],
  "@5xl": ["@5xl/settings:block", "@5xl/settings:hidden"],
};

export type ResponsiveTableHead = string | { label: string; srOnly?: boolean };

type Props = {
  /** Column headers; `srOnly` keeps a header for screen readers only (an Actions column). */
  head: ResponsiveTableHead[];
  rows: React.ReactNode[][];
  /** Shown when there are no rows; absent, nothing renders (the caller shows its own empty state). */
  empty?: string;
  numeric?: number[];
  /**
   * "settings": inside a Settings tab, whose root is the named `settings` container: no container of its own, and
   * the step is read from the tab's width.
   */
  container?: "settings";
  /** No border, radius or background; rows run edge to edge of a card (`-mx-5`), cells line up with its title. */
  bare?: boolean;
  /** Per-column classes (widths). */
  columnClass?: string[];
  /** A stable key per row: a filtered list keyed by index would hand one row's control state to another. */
  rowKey?: (i: number) => string;
  /** The card's accessible name. */
  rowLabel?: (i: number) => string;
} & (
  | { /** The width from which the table shows instead of cards (default: from the column count). */ at?: ResponsiveTableStep; wide?: never }
  | { at?: never; /** = at="@4xl" (the admin pages). */ wide?: boolean }
);

/**
 * A table where there's room for one, stacked cards where there isn't. It answers to its container's width, not the
 * screen's, so a table in a half-width column on a wide screen becomes cards too. Cards: the first column is the
 * card's title, the rest are label / value pairs. Both forms are in the page; CSS shows one.
 * Drawn in the browser: the rows arrive once and are rendered twice here. Rendered twice on the server, the same
 * cells were sent as references from the cards into the table, and React left the page hanging on the next
 * navigation (a filter or tab click did nothing).
 * The table form needs room for its columns: 28 rem for three or fewer, 48 rem otherwise, 56 rem with `wide` (a 1280 px laptop beside the admin sidebar has about 58).
 * Ceiling: both forms are in the DOM, so about 500 rows per table; past that, pages.
 */
export function ResponsiveTable({ head, rows, empty, numeric = [], wide = false, at, container, bare = false, columnClass, rowKey, rowLabel }: Props) {
  const step: ResponsiveTableStep = at ?? (wide ? "@4xl" : head.length <= 3 ? "@md" : "@3xl");
  const room = (container === "settings" ? SETTINGS_ROOM : ROOM)[step];
  if (!rows.length) return empty === undefined ? null : <p className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">{empty}</p>;
  const label = (h: ResponsiveTableHead) => (typeof h === "string" ? h : h.label);
  const srOnly = (h: ResponsiveTableHead | undefined) => typeof h === "object" && !!h.srOnly;
  const cell = bare ? "px-5 py-3" : "px-3 py-2.5";
  const key = (i: number) => rowKey?.(i) ?? i;
  const body = (
    <>
      <div className={cn("hidden overflow-x-auto", bare ? "-mx-5" : "rounded-xl border border-border bg-card", room[0])}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col" className={cn("whitespace-nowrap", cell, "font-medium", numeric.includes(i) && "text-right", columnClass?.[i])}>
                  {srOnly(h) ? <span className="sr-only">{label(h)}</span> : label(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r, i) => (
              <tr key={key(i)} className="align-top transition-colors hover:bg-muted/40">
                {r.map((c, j) => (
                  <td key={j} className={cn(cell, numeric.includes(j) && "whitespace-nowrap text-right tabular-nums")}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className={cn("divide-y divide-border", bare ? "-mx-5" : "rounded-xl border border-border bg-card", room[1])}>
        {rows.map((r, i) => (
          <li
            key={key(i)}
            aria-label={rowLabel?.(i)}
            // Off-screen cards skip layout and paint (Settings lists of up to 500).
            className={cn("flex flex-col gap-2.5", bare ? "px-5 py-4" : "px-4 py-3", "text-sm", container === "settings" && "[contain-intrinsic-size:auto_6rem] [content-visibility:auto]")}
          >
            <div className="min-w-0 break-words">{r[0]}</div>
            {r.length > 1 ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 @md:grid-cols-3">
                {r.slice(1).map((c, j) => (
                  <div key={j} className="min-w-0">
                    <dt className={cn("text-xs text-muted-foreground", srOnly(head[j + 1]) && "sr-only")}>{label(head[j + 1] ?? "")}</dt>
                    {/* Values left-aligned here (Money right-aligns itself for table columns). */}
                    <dd className="mt-0.5 break-words tabular-nums [&_.items-end]:items-start">{c}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
  return container === "settings" ? <div>{body}</div> : <div className="@container">{body}</div>;
}

/** The admin pages' name for it. */
export const Table = ResponsiveTable;
