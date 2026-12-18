import { day, PlanName } from "@/components/admin/ui";
import { PageSection } from "@/components/ui/page-section";
import { StatusBadge } from "@/components/ui/status-badge";
import { cents, usd } from "@/lib/x-cost";
import type { AdminSubscription } from "@/shared";

/** Whether a workspace's plan is on. A canceled one keeps its last period, whose end can still be ahead. */
export const PlanStatus = ({ status }: { status: AdminSubscription["status"] }) => (status === "ACTIVE" ? <StatusBadge tone="good">Active</StatusBadge> : <StatusBadge>Canceled</StatusBadge>);

/** When it renews while it is on, else when its last period started: canceling ends it early, and that day isn't recorded here. */
export const planPeriod = (s: AdminSubscription) => (s.status === "ACTIVE" ? `Renews ${day(s.periodEnd)}` : `Started ${day(s.periodStart)}`);

const count = (n: number) => n.toLocaleString("en");

/** One workspace's plan: what it is on, until when, and what its credits did. `subscription` null: it never had a plan. `unlimited`: needs none, so a canceled one isn't named. */
export function PlanCard({ subscription: s, credits, unlimited = false, x, actions }: { /** Whether it may post to X, and what that cost this month; left out, nothing is said. */ x?: { allowed: boolean; spend?: { used: number; limit: number } | null }; subscription: AdminSubscription | null; credits: number; unlimited?: boolean; actions?: React.ReactNode }) {
  const facts: [string, React.ReactNode][] = [
    ["Plan", s && !(unlimited && s.status === "CANCELED") ? <span key="p" className="inline-flex flex-wrap items-center gap-2"><PlanName id={s.plan} /><PlanStatus status={s.status} /></span> : <PlanName key="p" id={null} unlimited={unlimited} />],
    ...(s
      ? ([
          [s.status === "ACTIVE" ? "Current period" : "Last period", planPeriod(s)],
          ["Plan credits this period", `${count(s.granted)} added, ${count(s.spent)} used`],
        ] as [string, React.ReactNode][])
      : []),
    ["Credits left", count(credits)],
    ...(x ? ([["X posting", x.allowed ? "Allowed" : "Not allowed"], ...(x.spend && (x.allowed || x.spend.used > 0) ? [["X cost this month", `${usd(cents(x.spend.used))} of ${usd(cents(x.spend.limit))}`]] : [])] as [string, React.ReactNode][]) : []),
  ];
  return (
    <PageSection id="plan" title="Plan" actions={actions}>
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-meta text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-label-strong tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </PageSection>
  );
}
