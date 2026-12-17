import Link from "next/link";
import { cn } from "@/lib/utils";

/** "↑ 12.5% vs previous 30 days"; the arrow is read out as "up" or "down". "new": there was nothing before to compare with. null: what there was before is incomplete. */
export function ChangeLine({ change, versus }: { change: number | "new" | null; versus: string }) {
  const text = "text-meta text-muted-foreground";
  if (change === null) return <p className={text}>No comparison: some AI calls in the {versus} have no recorded cost</p>;
  if (change === "new") {
    return (
      <p className={text}>
        New<span className="sr-only">: nothing to compare with in the {versus}</span>
      </p>
    );
  }
  if (change === 0) return <p className={text}>No change vs {versus}</p>;
  const up = change > 0;
  return (
    <p className={text}>
      <span className="font-medium tabular-nums text-foreground">
        <span aria-hidden="true">{up ? "↑" : "↓"} </span>
        <span className="sr-only">{up ? "up " : "down "}</span>
        {Math.abs(change).toLocaleString("en", { maximumFractionDigits: 1 })}%
      </span>{" "}
      vs {versus}
    </p>
  );
}

/** One figure on the Overview, with its change line as `children`. `muted`: words in place of a number that isn't recorded. */
export function OverviewStat({ label, value, muted, hint, href, children }: { label: string; value: React.ReactNode; muted?: boolean; hint?: string; href?: string; children?: React.ReactNode }) {
  const body = (
    <>
      <p className="text-body text-muted-foreground">{label}</p>
      <p className={cn("text-page tabular-nums", muted && "text-muted-foreground")}>{value}</p>
      {children}
      {hint ? <p className="text-meta text-muted-foreground">{hint}</p> : null}
    </>
  );
  const box = "flex min-w-0 flex-col gap-1 rounded-card border border-card-line bg-card px-5 py-4";
  return href ? (
    <Link href={href} className={cn(box, "transition-colors hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}
