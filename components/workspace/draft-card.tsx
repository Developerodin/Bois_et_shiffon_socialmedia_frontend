import type { ReactNode } from "react";

/**
 * The thing under review in a drawer: what kind it is, its title, where it stands, then its body under a line.
 * `title` is the caller's own heading (its level, id and focus are the caller's), shown in the draft title size.
 */
export function DraftCard({ kind, title, aside, label, labelledBy, children }: { kind: string; title: ReactNode; /** Beside the title: its status, or the draft's Edit button. */ aside?: ReactNode; /** The region's name: its own words, or else its heading's id. */ label?: string; labelledBy?: string; children: ReactNode }) {
  return (
    <section aria-label={label} aria-labelledby={labelledBy} className="rounded-card border border-card-line bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-border pb-4">
        <div className="min-w-0">
          <p className="text-section text-muted-foreground">{kind}</p>
          {title}
        </div>
        {aside}
      </div>
      <div className="pt-4">{children}</div>
    </section>
  );
}
