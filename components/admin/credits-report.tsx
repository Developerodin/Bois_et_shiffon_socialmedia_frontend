import Link from "next/link";
import type { AdminCredits } from "@/shared";
import { ChangeLine, OverviewStat } from "@/components/admin/overview-stat";
import { BREAKDOWNS, CREDITS_ABOUT, STATS } from "@/components/admin/page-words";
import { DayChart } from "@/components/admin/spend-chart";
import { Breakdown } from "@/components/admin/spend-tables";
import type { Period } from "@/components/admin/spend-view";
import { Empty } from "@/components/admin/ui";
import { PageSection } from "@/components/ui/page-section";

const REASONS: Record<string, string> = {
  "plan-credits": "Plan credits",
  "initial-grant": "Starter credits",
  "top-up": "Top-ups",
  "site-audit": "Website audit",
  "reel-render": "Reel video",
  "voice-clone": "Voice clone",
  "blog-write": "Article",
  "seo-brief": "SEO brief",
  "story-write": "Story",
};
/** A ledger reason in words; one not listed is its code, spelled out ("template-preview" is "Template preview"). */
export function reasonWords(reason: string) {
  const [kind, agent] = reason.split(":");
  const words = REASONS[kind] ?? (kind.charAt(0).toUpperCase() + kind.slice(1)).replaceAll("-", " ");
  return agent ? `${words}: ${agent}` : words;
}
const reason = (code: string) => <span key="r" title={code}>{reasonWords(code)}</span>;
const count = (n: number) => (n ? n.toLocaleString("en") : <Empty key="n" />);

/** Credits added and used over a period. `platform`: every workspace's, so they are listed too. */
export function CreditsReport({ c, period: { span, versus }, platform }: { c: AdminCredits; period: Period; platform: boolean }) {
  const title = `Credits used per day, ${span}`;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <OverviewStat label={STATS.credits.used} value={c.used.toLocaleString("en")}>
          {c.change ? <ChangeLine change={c.change.used.changePct} versus={versus} /> : null}
        </OverviewStat>
        <OverviewStat label={STATS.credits.added} value={c.added.toLocaleString("en")}>
          {c.change ? <ChangeLine change={c.change.added.changePct} versus={versus} /> : null}
        </OverviewStat>
        <OverviewStat label={STATS.credits.uses} value={c.uses.toLocaleString("en")} hint="Refunded ones left out" />
      </div>

      <PageSection id="trend" title={title} description={CREDITS_ABOUT}>
        <DayChart bare points={c.days} title={title} unit="credits" total empty="No credits used in this period." />
      </PageSection>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <Breakdown {...BREAKDOWNS.reason} empty="No credits used." rows={c.byReason.map((r) => [reason(r.reason), count(r.uses), count(r.used)])} />
        <Breakdown {...BREAKDOWNS.source} empty="No credits added." rows={c.bySource.map((r) => [reason(r.reason), count(r.added)])} />
      </div>
      {platform ? (
        <Breakdown
          id="by-workspace"
          title="By workspace"
          description="The 100 that used most. Credits left is today’s balance, whatever the dates above."
          head={["Workspace", "Credits used", "Charges", "Credits added", "Credits left"]}
          numeric={[1, 2, 3, 4]}
          empty="No credits added or used."
          rows={c.byWorkspace.map((w) => [
            <Link key="w" href={`/admin/workspaces/${w.id}/spend?view=credits`} prefetch={false} className="font-medium underline-offset-4 hover:underline">
              {w.name}
            </Link>,
            count(w.used),
            count(w.uses),
            count(w.added),
            w.unlimited ? "Unlimited" : w.balance.toLocaleString("en"),
          ])}
        />
      ) : null}
    </>
  );
}
