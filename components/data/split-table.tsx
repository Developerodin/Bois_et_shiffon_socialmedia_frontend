import { ScrollTable } from "@/components/ui/scroll-table";

export type SplitRow = { key: string; name: string; /** Its share of the bars' scale. */ value: number; cells: string[] };

/** A row's bar under its name: its value against the largest row's (`top`). Decoration: the number is in a cell. */
export function RowBar({ value, top, colour = "var(--chart-1)" }: { value: number; top: number; colour?: string }) {
  return (
    <span aria-hidden className="mt-1 block h-1.5">
      {value > 0 ? <span data-mark="x" className="block h-full min-w-0.5 rounded-r-full" style={{ width: `${(value / top) * 100}%`, background: colour }} /> : null}
    </span>
  );
}

/**
 * One measure split by a name (visits by channel, spend by placement), largest first: a table whose first column also
 * draws the row's bar against the largest row. The bar is decoration; every number is in the cells, so the table is its
 * own table view. `columns`: the number columns' heads, the first being what the bars show. One colour
 * (--chart-1): the rows are ranked, not told apart by it, unless `colours` gives each row its slice's in a donut beside it.
 */
export function SplitTable({ title, hideTitle = false, note, nameHead, columns, rows, colours, scale, empty = "No numbers for these days." }: {
  title: string; /** The card's own heading already says it: the title only names the table for screen readers. */ hideTitle?: boolean; /** The bars' full width, shared by tables side by side; else this table's largest row. */ scale?: number; note?: React.ReactNode; nameHead: string; columns: string[]; rows: SplitRow[]; colours?: string[]; empty?: string;
}) {
  const top = scale ?? Math.max(...rows.map((r) => r.value), 0);
  return (
    <div data-draw className="flex min-w-0 flex-col gap-1.5">
      <h3 className={hideTitle ? "sr-only" : "text-sm font-medium"}>{title}</h3>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      {rows.length ? (
        <ScrollTable label={`${title} table, scrolls`}>
          {() => (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">{nameHead}</th>
                  {columns.map((c) => <th key={c} scope="col" className="whitespace-nowrap py-2 pl-3 text-right font-medium">{c}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r, at) => (
                  // With its place: a provider can give two rows one name ("(not set)").
                  <tr key={`${at}:${r.key}`}>
                    <th scope="row" className="w-full min-w-36 py-2 pr-3 text-left font-normal">
                      <span className="block break-words [overflow-wrap:anywhere]">{r.name}</span>
                      <RowBar value={r.value} top={top} colour={colours?.[at]} />
                    </th>
                    {r.cells.map((c, i) => <td key={columns[i]} className="whitespace-nowrap py-2 pl-3 text-right tabular-nums">{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </ScrollTable>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}
