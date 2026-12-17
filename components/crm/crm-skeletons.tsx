"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Building2, FileText, MessagesSquare, Users, type LucideIcon } from "lucide-react";
import { CRM_TAB_LABEL, type CrmTab } from "@/components/crm/crm-link";
import { followUpChips } from "@/components/crm/follow-ups/labels";
import { closesDeal } from "@/components/crm/pipeline/labels";
import { Strip } from "@/components/data/report-bars";
import { Badge, Control, Field, Labelled, Line } from "@/components/settings/settings-skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ListCard, ListDetail, type ListLoading } from "@/components/ui/list-detail";
import { PageSection } from "@/components/ui/page-section";
import { Bar, LoadingArea } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { DEAL_STAGE_LABEL, DEAL_STAGES, type DealStage, type FollowUpFilter } from "@/shared";
import { ROWS } from "@/components/ui/skeleton-rows";

/**
 * What /crm shows while it loads: per tab, its real cards and known words, with grey bars where its data goes. The route
 * (loading.tsx) and the tab's own load draw the same ones, so nothing moves between them. The route doesn't know the
 * viewer's permissions yet and takes them as yes.
 */

const Head = () => <Line w="w-24" h="h-4" />;
/** A small heading over its part of a page. */
const Block = ({ children, boxed }: { children: ReactNode; boxed?: boolean }) => (
  <div className={cn("flex flex-col gap-2", boxed && "rounded-xl border border-border p-3")}><Head />{children}</div>
);
const Area = () => <div className="h-24 rounded-control border border-border" />;
const Small = ({ w }: { w: string }) => <Control className={cn("h-8 self-start", w)} />;
/** A bordered list: a name and its badge, or (`plain`) a smaller word. */
export const BoxRows = ({ rows = 1, plain }: { rows?: number; plain?: boolean }) => (
  <div className="divide-y divide-border rounded-xl border border-border">
    {ROWS.slice(0, rows).map((r) => (
      <div key={r} className="flex items-center justify-between gap-3 px-3 py-2"><Line w="w-40" />{plain ? <Line w="w-16" h="h-4" /> : <Badge />}</div>
    ))}
  </div>
);

/** A list's row: a line, then (`badge`) a line with one, then a smaller one with something at its end. */
const Row = ({ top, badge, end }: { top?: ReactNode; badge?: boolean; end?: string }) => (
  <>
    <div className="flex items-center justify-between gap-2"><Line w="w-32" />{top}</div>
    {badge ? <Badge w="w-20" /> : null}
    <div className="flex items-center justify-between gap-2"><Line w="w-28" h="h-4" />{end ? <Line w={end} h="h-4" /> : null}</div>
  </>
);

type Pane = {
  list: { id: string; title: string; description?: ReactNode; top?: ReactNode; loading: ListLoading };
  placeholder: { icon: LucideIcon; title: string; description: string };
};
export const CUSTOMERS_INTRO = "The people the business sells to: contact details, the team’s notes, and their quotes.";
export const CUSTOMERS: Pane = {
  list: {
    id: "customers-list",
    title: "All customers",
    description: "Latest activity first",
    // The gap above the search's empty hint line too.
    top: <Field className="mb-1.5" w="w-44" />,
    loading: { label: "Loading customers", row: <Row end="w-16" /> },
  },
  placeholder: { icon: Users, title: "No customer open", description: "Pick a customer to see their details, notes and quotes, or add a new one." },
};
export const COMPANIES: Pane = {
  list: { id: "companies-list", title: "All companies", description: "By name", loading: { label: "Loading companies", row: <Row /> } },
  placeholder: { icon: Building2, title: "No company open", description: "Pick a company to change its name, website or owner and see its customers." },
};
export const FOLLOW_UPS_INTRO = "Conversations waiting on the team or on the customer. Overdue: a reply waiting over a day, the customer silent for a week, or a next action past its day.";
export const FOLLOW_UPS: Pane = {
  list: { id: "follow-ups-list", title: "Follow-ups", loading: { label: "Loading follow-ups", row: <Row top={<Line w="w-16" h="h-4" />} badge /> } },
  placeholder: { icon: MessagesSquare, title: "No conversation open", description: "Pick a conversation to see its messages, log a new one, or change who follows it up." },
};
export const QUOTES_INTRO = "Quotes become Shopify draft orders when you say so. The customer gets Shopify’s invoice email only when you send it.";
export const QUOTES: Pane = {
  list: { id: "quotes-list", title: "All quotes", description: <Line w="w-48" h="h-[21px]" />, loading: { label: "Loading quotes", row: <Row top={<Badge w="w-14" />} end="w-16" /> } },
  placeholder: { icon: FileText, title: "No quote open", description: "Pick a quote to see and edit it, or start a new one." },
};

/** Follow-ups' chips with a number: its place until the counts are in, so a chip doesn't push the next one to a new line. */
export const ChipCount = ({ filter }: { filter: FollowUpFilter }) => (filter === "open" || filter === "closed" ? null : <Bar className="ml-1.5 inline-block h-2.5 w-2" />);
/** A switch in the size the tabs draw it (SegmentedRadios in customers-tab.tsx, follow-ups-tab.tsx). */
const Chips = ({ words }: { words: { label: string; count?: ReactNode }[] }) => (
  <div aria-hidden="true" className="flex max-w-full gap-1 self-start overflow-hidden rounded-control bg-background p-1">
    {words.map((c) => <span key={c.label} className="shrink-0 whitespace-nowrap px-3 py-1 text-xs font-medium pointer-coarse:min-h-11"><Bar>{c.label}</Bar>{c.count}</span>)}
  </div>
);

const CustomerBars = () => (
  <div className="@container flex min-w-0 flex-col gap-5">
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 @lg:grid-cols-2">
        <Labelled w="w-10"><Field /></Labelled>
        <Labelled w="w-24"><Field /></Labelled>
        <Labelled w="w-16"><Field /><div className="flex h-8 items-center px-3 pointer-coarse:min-h-11"><Bar className="h-2.5 w-24" /></div></Labelled>
        <Labelled w="w-28"><Field /></Labelled>
        <Labelled w="w-10"><Field /></Labelled>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 @lg:col-span-2">
          <Labelled w="w-32"><Field /></Labelled>
          <Labelled w="w-8"><Field className="w-36" /></Labelled>
        </div>
      </div>
      <Control className="w-16 self-start" />
    </div>
    <Block><BoxRows plain /><div className="flex gap-2"><Control className="w-24" /><Field className="flex-1" /><Small w="w-14" /></div></Block>
    <Block><Area /><Small w="w-20" /><Line w="w-24" /></Block>
    <Block><BoxRows /></Block>
    <Block><BoxRows /></Block>
    <Block><BoxRows /></Block>
  </div>
);
const CompanyBars = () => (
  <div className="@container flex min-w-0 flex-col gap-5">
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 @lg:grid-cols-2">
        <Labelled w="w-10"><Field /></Labelled>
        <Labelled w="w-28"><Field /></Labelled>
        <Labelled w="w-10"><Field /></Labelled>
      </div>
      <Control className="w-16 self-start" />
    </div>
    <Block><BoxRows rows={3} plain /></Block>
  </div>
);
const ConversationBars = () => (
  <div className="@container flex min-w-0 flex-col gap-5">
    <div className="flex flex-wrap gap-2"><Small w="w-44" /><Small w="w-16" /><Small w="w-44" /></div>
    <div className="flex flex-col gap-3">
      <Labelled w="w-28"><Field /></Labelled>
      <div className="grid gap-3 @lg:grid-cols-[12rem_minmax(0,1fr)_auto]">
        <Labelled w="w-10"><Field /></Labelled>
        <Labelled w="w-20"><Field /></Labelled>
        <Labelled w="w-8"><Field className="@lg:w-36" /></Labelled>
      </div>
      <Small w="w-14" />
    </div>
    <Block boxed><Line w="w-32" /><div className="flex gap-2"><Small w="w-24" /><Small w="w-24" /></div></Block>
    <Block boxed>
      <div className="flex flex-col gap-3">
        <Labelled w="w-24"><Line w="w-44" /></Labelled>
        <div className="flex flex-wrap gap-3"><Labelled w="w-8"><Field className="w-24" /></Labelled><Labelled w="w-16"><Field className="w-52" /></Labelled></div>
        <Labelled w="w-24"><Area /></Labelled>
        <Line w="w-80" h="h-4" />
        <Small w="w-32" />
      </div>
    </Block>
    <Block>{ROWS.slice(1).map((r) => <div key={r} className="flex flex-col gap-1 rounded-xl border border-border px-3 py-2"><Line w="w-40" h="h-4" /><Line w="w-3/4" /></div>)}</Block>
  </div>
);
const QuoteBars = () => (
  <div className="@container flex min-w-0 flex-col gap-5">
    <Block boxed><div className="flex flex-wrap items-center gap-2"><Line w="w-40" /><Small w="w-32" /></div></Block>
    <Block boxed><div className="flex flex-wrap items-center gap-2"><Line w="w-32" /><Small w="w-28" /></div></Block>
    <div className="grid gap-4 @lg:grid-cols-2">
      <Labelled w="w-24"><Field /></Labelled>
      <Labelled w="w-56"><Field /></Labelled>
    </div>
    <Labelled w="w-24">
      <div className="flex flex-col gap-3">
        {ROWS.slice(1).map((r) => <div key={r} className="grid grid-cols-[minmax(0,1fr)_5rem_7rem] gap-2"><Field /><Field w="w-6" /><Field w="w-12" /></div>)}
        <div className="flex gap-2 rounded-xl bg-muted/50 p-3"><Field className="flex-1" /><Small w="w-16" /><Small w="w-32" /></div>
      </div>
    </Labelled>
    <Labelled w="w-16"><Field className="w-28" w="w-10" /></Labelled>
    <div className="grid gap-4 @lg:grid-cols-2">
      <Labelled w="w-36"><Area /></Labelled>
      <Labelled w="w-40"><Area /></Labelled>
    </div>
  </div>
);

/**
 * One open item while it is read, and while a link to it (`?customer=`) waits for the list: what its card's header holds
 * and its body. `title`: until its name is known.
 */
export const DETAIL = {
  customer: { title: "Customer", label: "Loading the customer", description: undefined, actions: <Control className="h-8 w-36" w="w-24" />, bars: <CustomerBars /> },
  company: { title: "Company", label: "Loading the company", description: <Line w="w-20" h="h-[21px]" />, actions: undefined, bars: <CompanyBars /> },
  conversation: { title: "Conversation", label: "Loading the conversation", description: <div className="flex items-center gap-2"><Badge w="w-20" /><Line w="w-32" /></div>, actions: undefined, bars: <ConversationBars /> },
  quote: { title: "Quote", label: "Loading the quote", description: <div className="flex items-center gap-2"><Badge w="w-14" /><Line w="w-40" /></div>, actions: <><Control className="h-8 w-36" w="w-24" /><Control className="h-8 w-28" w="w-16" /></>, bars: <QuoteBars /> },
};
export function DetailLoading({ kind }: { kind: keyof typeof DETAIL }) {
  const { label, bars, ...head } = DETAIL[kind];
  return <PageSection id={kind} {...head}><LoadingArea label={label}>{bars}</LoadingArea></PageSection>;
}

/** The board's strip: six columns side by side scroll sideways inside it, never the page. */
export const PipelineBoard = ({ children }: { children: ReactNode }) => (
  <div className="-mx-1 overflow-x-auto px-1 pb-2">
    <div className="grid auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3">{children}</div>
  </div>
);
/** A stage's column: its name, how many deals and what they are worth, then its cards. */
export const StageColumn = ({ stage, count, total, reveal, children }: { stage: DealStage; count: ReactNode; total: ReactNode; reveal?: string; children: ReactNode }) => (
  <section aria-labelledby={`stage-${stage}-h`} className="flex min-w-0 flex-col gap-2 rounded-card border border-card-line bg-card p-3">
    <header className="flex flex-col gap-0.5 px-1">
      <h2 id={`stage-${stage}-h`} className="flex items-baseline justify-between gap-2 font-display text-base font-medium">
        {DEAL_STAGE_LABEL[stage]}
        <span className={cn("text-xs font-normal tabular-nums text-muted-foreground", reveal)}>{count}</span>
      </h2>
      <div className={cn("text-xs text-muted-foreground tabular-nums", reveal)}>{total}</div>
      {closesDeal(stage) ? <p className="text-xs text-muted-foreground">Last 90 days</p> : null}
    </header>
    {children}
  </section>
);
export const PipelineSkeleton = () => (
  <LoadingArea label="Loading the pipeline">
    <PipelineBoard>
      {DEAL_STAGES.map((stage) => (
        <StageColumn key={stage} stage={stage} count={<Bar className="inline-block h-2.5 w-2" />} total={<Line w="w-20" h="h-4" />}>
          {ROWS.slice(1).map((r) => (
            <div key={r} className="flex flex-col gap-1.5 rounded-xl border border-border bg-background p-3">
              <Line w="w-36" />
              <Line w="w-28" h="h-4" />
              <div className="mt-1.5 flex items-center gap-2"><Line w="w-8" h="h-4" /><Control className="h-8 w-28" w="w-14" /></div>
            </div>
          ))}
        </StageColumn>
      ))}
    </PipelineBoard>
  </LoadingArea>
);

/** A tab's first line, with the place of its button. */
const Intro = ({ button, children }: { button: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="max-w-prose text-sm text-muted-foreground">{children}</p>
    <Control className={button} w="w-20" />
  </div>
);
export const PIPELINE_INTRO = "Enquiries and sales opportunities by stage. A sent or accepted quote moves its deal forward; nothing moves back by itself.";

const PaneLoading = ({ pane, open }: { pane: Pane; open: keyof typeof DETAIL | false }) => (
  <ListDetail list={<ListCard {...pane.list} />} detail={open ? <DetailLoading kind={open} /> : null} placeholder={<EmptyState variant="card" {...pane.placeholder} />} />
);

function TabLoading({ tab }: { tab: CrmTab }) {
  const params = useSearchParams();
  if (tab === "follow-ups") {
    const top = <Chips words={followUpChips(null).map((c) => ({ label: c.label, count: <ChipCount filter={c.filter} /> }))} />;
    return (
      <>
        <p className="max-w-prose text-sm text-muted-foreground">{FOLLOW_UPS_INTRO}</p>
        <PaneLoading pane={{ ...FOLLOW_UPS, list: { ...FOLLOW_UPS.list, top } }} open={params.has("c") && "conversation"} />
      </>
    );
  }
  if (tab === "pipeline") return <><Intro button="w-28">{PIPELINE_INTRO}</Intro><PipelineSkeleton /></>;
  if (tab === "quotes") return <><Intro button="w-30">{QUOTES_INTRO}</Intro><PaneLoading pane={QUOTES} open={params.has("quote") && "quote"} /></>;
  const companies = params.has("company") && !params.has("customer");
  return (
    <>
      <Intro button="w-36">{CUSTOMERS_INTRO}</Intro>
      <Chips words={[{ label: "Customers" }, { label: "Companies" }]} />
      {companies ? <PaneLoading pane={COMPANIES} open="company" /> : <PaneLoading pane={CUSTOMERS} open={params.has("customer") && "customer"} />}
    </>
  );
}

/** /crm/quotes/[id]/print: the Print button, then QuoteSheet. */
const PrintLoading = () => (
  <div className="mx-auto flex max-w-3xl flex-col gap-6">
    <Small w="w-16" />
    <LoadingArea label="Loading the quote" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-2"><Line w="w-56" h="h-7" /><Line w="w-36" /></div>
      <Line w="w-48" />
      <div className="divide-y divide-border">
        {[...ROWS, 3].map((r) => <div key={r} className="flex items-center gap-6 py-1"><div className="min-w-0 flex-1"><Line w={r ? "w-48" : "w-10"} /></div><Line w="w-6" /><Line w="w-20" /></div>)}
      </div>
      <div className="ml-auto flex w-full max-w-xs flex-col gap-1">{ROWS.map((r) => <div key={r} className="flex justify-between"><Line w="w-16" /><Line w="w-20" /></div>)}</div>
    </LoadingArea>
  </div>
);

/** /crm's loading state: the tab the URL names, else Customers, as for someone who may open them all. */
export function CrmLoading() {
  const asked = useSearchParams().get("tab");
  const tabs = Object.keys(CRM_TAB_LABEL) as CrmTab[];
  if (usePathname().endsWith("/print")) return <PrintLoading />;
  return (
    <div className="flex flex-col gap-5">
      <Strip words={Object.values(CRM_TAB_LABEL)} />
      <TabLoading tab={tabs.find((t) => t === asked) ?? "customers"} />
    </div>
  );
}
