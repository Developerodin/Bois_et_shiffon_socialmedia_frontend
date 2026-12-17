import Link from "next/link";
import type { AdminSpend } from "@/shared";
import { BREAKDOWNS } from "@/components/admin/page-words";
import { Empty, Money, Table, type Fx } from "@/components/admin/ui";
import { PageSection } from "@/components/ui/page-section";

const COMPACT = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const compact = (n: number) => (n ? COMPACT.format(n) : <Empty />);
const count = (n: number) => (n ? n.toLocaleString("en") : <Empty key="n" />);

/** One breakdown as a card with its table. */
export function Breakdown({ id, title, description, ...table }: { id: string; title: string; description?: string; head: string[]; rows: React.ReactNode[][]; numeric: number[]; empty: string; wide?: boolean }) {
  return (
    <PageSection id={id} title={title} description={description}>
      <Table {...table} bare={table.rows.length > 0} />
    </PageSection>
  );
}

/** Every breakdown of the spend response. `platform`: every workspace's spend, so it is split by workspace; one workspace's by project. */
export function SpendTables({ s, fx, platform }: { s: AdminSpend; fx: Fx; platform: boolean }) {
  const aiTotal = s.aiUsd || 1;
  return (
    <>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        {platform ? (
          <Breakdown
            {...BREAKDOWNS.workspace}
            empty="No AI calls."
            rows={s.byWorkspace.map((r) => [
              r.id && r.name !== "Test runs" && r.name !== "Deleted workspace" ? (
                <Link key="n" href={`/admin/workspaces/${r.id}/spend`} prefetch={false} className="font-medium underline-offset-4 hover:underline">
                  {r.name}
                </Link>
              ) : (
                r.name
              ),
              count(r.calls),
              <Money key="m" usd={r.usd} fx={fx} share={r.usd / aiTotal} />,
            ])}
          />
        ) : (
          <Breakdown {...BREAKDOWNS.project} empty="No AI calls." rows={s.byBrand.map((r) => [r.name, count(r.calls), <Money key="m" usd={r.usd} fx={fx} share={r.usd / aiTotal} />])} />
        )}
        <div className="flex min-w-0 flex-col gap-6">
          <Breakdown {...BREAKDOWNS.tier} empty="No AI calls." rows={s.byTier.map((r) => [<span key="t" className="capitalize">{r.tier}</span>, count(r.calls), <Money key="m" usd={r.usd} fx={fx} />])} />
          <Breakdown {...BREAKDOWNS.api} empty="No other paid API calls." rows={s.byApi.map((r) => [r.api, count(r.calls), <Money key="m" usd={r.usd} fx={fx} />])} />
        </div>
      </div>
      <Breakdown
        id="by-model"
        title="By model"
        wide
        head={["Model", "Calls", "Input tokens", "From cache", "Output tokens", "Spend"]}
        numeric={[1, 2, 3, 4, 5]}
        empty="No AI calls."
        rows={s.byModel.map((r) => [<span key="m" className="font-mono text-xs">{r.model}</span>, count(r.calls), compact(r.input), r.input ? `${Math.round((100 * r.cached) / r.input)}%` : <Empty key="c" />, compact(r.output), <Money key="u" usd={r.usd} fx={fx} />])}
      />
      <Breakdown id="by-task" title="By task" description="The 25 that cost most." head={["Task", "Calls", "Spend"]} numeric={[1, 2]} empty="No AI calls." rows={s.byTask.map((r) => [<span key="t" className="font-mono text-xs">{r.task}</span>, count(r.calls), <Money key="u" usd={r.usd} fx={fx} />])} />
    </>
  );
}
