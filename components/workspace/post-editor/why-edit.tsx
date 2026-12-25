import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { ContentItem } from "@/components/workspace/content-panels";
import { QualityCheck } from "@/components/workspace/quality-check";
import { cn } from "@/lib/utils";

/** Longer than this, the note or the list starts folded: the form is what the page is for. */
const LONG_NOTE = 300;
const MANY_FINDINGS = 3;

function Fold({ title, open, tint, children }: { title: string; open: boolean; tint: string; children: ReactNode }) {
  return (
    <details open={open} className={cn("group/why rounded-inset px-3 py-2 text-sm", tint)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open/why:rotate-90 motion-reduce:transition-none" />
      </summary>
      <div className="pt-1">{children}</div>
    </details>
  );
}

/** Why the version being edited needs work: what the approver wrote when sending it back, and what its quality check found. Nothing when there is neither. */
export function WhyEdit({ latest }: { latest: NonNullable<ContentItem["latest"]> }) {
  const { review, check, checkOptional = false } = latest;
  const sentBack = review && review.verdict !== "APPROVED" ? review : null;
  const note = sentBack?.note?.trim();
  const findings = check?.results.filter((r) => r.status !== "pass").length ?? 0;
  if (!sentBack && !findings) return null;
  return (
    <section aria-label="Why it needs editing" className="flex flex-col gap-2">
      {sentBack && (
        <Fold title={sentBack.verdict === "REJECTED" ? "Rejected by the approver" : "Changes requested by the approver"} open={(note?.length ?? 0) <= LONG_NOTE} tint="bg-warning/10">
          <p className={cn("whitespace-pre-wrap break-words", !note && "text-muted-foreground")}>{note || (sentBack.verdict === "REJECTED" ? "This version won’t go out as it is." : "This version needs changes before it can go out.")}</p>
        </Fold>
      )}
      {check && findings > 0 && (
        <Fold title={`Quality check: ${findings} ${checkOptional ? "suggestion" : "thing"}${findings === 1 ? "" : "s"}${checkOptional ? "" : " to fix"}`} open={findings <= MANY_FINDINGS} tint="bg-background">
          <QualityCheck check={check} optional={checkOptional} findingsOnly />
        </Fold>
      )}
    </section>
  );
}
