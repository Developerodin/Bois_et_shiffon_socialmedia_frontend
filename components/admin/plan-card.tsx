import { day, PlanName } from "@/components/admin/ui";
import { PageSection } from "@/components/ui/page-section";
import { StatusBadge } from "@/components/ui/status-badge";
import type { AdminSubscription } from "@/shared";

/** Whether a workspace's plan is on. A canceled one keeps its last period, so its dates alone would look current. */
export const PlanStatus = ({ status }: { status: AdminSubscription["status"] }) => (status === "ACTIVE" ? <StatusBadge tone="good">Active</StatusBadge> : <StatusBadge>Canceled</StatusBadge>);

const count = (n: number) => n.toLocaleString("en");

/** One workspace's plan: what it is on, until when, and what its credits did. `subscription` null: it never had a plan. */
export function PlanCard({ subscription: s, credits }: { subscription: AdminSubscription | null; credits: number }) {
  const facts: [string, React.ReactNode][] = [
    ["Plan", s ? <span key="p" className="inline-flex flex-wrap items-center gap-2"><PlanName id={s.plan} /><PlanStatus status={s.status} /></span> : <PlanName key="p" id={null} />],
    ...(s
      ? ([
          [s.status === "ACTIVE" ? "Current period" : "Last period", s.status === "ACTIVE" ? `Renews ${day(s.periodEnd)}` : `${day(s.periodStart)} to ${day(s.periodEnd)}`],
          ["Plan credits this period", `${count(s.granted)} added, ${count(s.spent)} used`],
        ] as [string, React.ReactNode][])
      : []),
    ["Credits left", count(credits)],
  ];
  return (
    <PageSection id="plan" title="Plan">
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
