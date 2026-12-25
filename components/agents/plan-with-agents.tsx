"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, LoaderCircle, Sparkles } from "lucide-react";
import { ensureWorkLanguage, isRunCancelled } from "@/components/languages/languages";
import type { Campaign } from "@/components/products/api";
import { errorMessage, request, type Connection } from "@/components/settings/api";
import { useLoad } from "@/components/settings/shared";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { useFeatureOn } from "@/components/shell/features";
import { useRunPrice } from "@/components/shell/use-plan-credits";
import type { Conns } from "@/components/social/channel-connection";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { startWorkflow } from "@/components/workflow/api";
import { ProductPicker, type PickedProduct } from "@/components/workflow/product-picker";
import { WorkflowPanel } from "@/components/workflow/workflow-panel";
import type { Opportunity } from "@/components/workspace/content-panels";
import { useBrandData } from "@/components/workspace/use-job";
import { creditsText, loadPlanCredits, withPrice, workspaceIdOf } from "@/lib/plan-credits";
import { PLAN_IDEAS_PATHS, planIdeas } from "@/lib/ideas-filter";
import { campaignChoices, destinationsFor, LARGE_BATCH, newRequestId, plannableIdeas, preselectDestinations, presetIdeaIds, brandDayFromNow, presetStartDay, selectable, separateCopies, targetsFor, toggleDestination, upperBound, type Destination } from "@/lib/workflow";
import { MAX_WORKFLOW_IDEAS, MAX_WORKFLOW_POSTS, MAX_WORKFLOW_PRODUCTS, MAX_WORKFLOW_START_DAYS, MAX_WORKFLOW_TARGETS, type StartWorkflowRequest } from "@/shared";
import { cn } from "@/lib/utils";

// Module-level: useBrandData restarts its polling when `pick` changes.
const pickIdeas = (d: { opportunities: Opportunity[] }) => d.opportunities;
const pickHand = (d: { plannerHandChannels?: boolean }) => d.plannerHandChannels === true;
const pickConns = (d: { connections: Connection[] }) => d.connections;
const pickCampaigns = (d: { campaigns: Campaign[] }) => d.campaigns;

const STEPS = ["destinations", "products", "ideas", "schedule", "start"] as const;
type Step = (typeof STEPS)[number];
const STEP_LABEL: Record<Step, string> = { destinations: "Where to post", products: "Products", ideas: "Ideas", schedule: "Schedule", start: "Start" };
type ProductMode = "none" | "manual" | "scout";
type IdeaSource = "scout" | "mine";

const STATE_BADGE: Record<Destination["state"], { label: string; tone: "good" | "warn" | "muted" | "info" }> = {
  connected: { label: "Connected", tone: "good" },
  reconnect: { label: "Needs reconnect: draft only", tone: "warn" },
  none: { label: "Not connected: draft only", tone: "muted" },
  manual: { label: "Posted by hand", tone: "info" },
  off: { label: "Not planned by the agents yet", tone: "muted" },
  unknown: { label: "Connection not shown to you", tone: "muted" },
};
const COPIES_NOTE = "Each account gets its own copy of every post. Each copy is written, checked and approved separately.";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Radio({ name, checked, onChange, disabled, title, note }: { name: string; checked: boolean; onChange: () => void; disabled?: boolean; title: string; note: ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60", checked ? "border-control" : "border-border")}>
      <input type="radio" name={name} className="mt-0.5 size-4 shrink-0 accent-primary" checked={checked} disabled={disabled} onChange={onChange} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{note}</span>
      </span>
    </label>
  );
}

/**
 * "Create with agents": a content workflow in five steps, then its progress and reviews in the same dialog.
 * 1. Where to post: each connected account, or a network that isn't connected (draft only, ticked on purpose). One
 *    account per network, or several with the flag `multi-account`.
 * 2. Products: brand posts (none), chosen products (locked: the agents use only these) or Scout's recommendations.
 * 3. Ideas: Scout finds fresh ones (you keep some before anything is planned), or your shortlisted and new ones; and
 *    optionally a campaign to plan for (every post is then for it).
 * 4. Schedule: the first day and how many posts each destination gets at most.
 * 5. Start: the summary and the price (Scout now and the Planner after you keep the ideas, or the Planner now).
 * The workflow then stops after each agent for one approval of its whole batch (ideas, plan, briefs); each post
 * ends at the usual approval. `filter`: a calendar channel filter to preselect (a group preselects its networks).
 * `conns`: the page's connections when it has them, else they are read here (a role that can't read them sees every
 * network as "not shown"). `ideaIds`: ideas to preselect (the first MAX_WORKFLOW_IDEAS), listed even if not shortlisted;
 * the Ideas panel and Scout's drawer open it with theirs. `source`: where it was opened from, stored on the workflow.
 * `date`: a calendar day to start the plan on (presetStartDay: tomorrow when it can't be). `campaign`: the calendar's
 * campaign filter, preselected in the Ideas step's campaign picker (sent as the workflow's campaignId); the person can
 * pick another or none. `product`: the calendar's product filter, chosen in the Products step in the same way. The picker lists the brand's campaigns not ended yet (brand.read, as the campaigns list).
 * With `open`/`onOpenChange` the caller opens it (a calendar day) and no button shows.
 * Only for roles that can run agents (agents.run).
 */
export function PlanWithAgents({ base, perms, filter, conns, label = "Create with agents", variant = "default", labelClassName, ideaIds: presetIdeas, source: origin = "web-wizard", disabled, date, campaign, product, open: openProp, onOpenChange }: {
  base: string; perms: string[]; filter?: string; conns?: Conns; label?: string; variant?: "default" | "secondary" | "outline";
  /** e.g. sr-only on a narrow toolbar, leaving the icon. */ labelClassName?: string;
  ideaIds?: readonly string[]; source?: "web-wizard" | "web-ideas"; disabled?: boolean;
  date?: string; campaign?: { id: string; name: string }; product?: PickedProduct; open?: boolean; onOpenChange?: (o: boolean) => void;
}) {
  const canRun = perms.includes("agents.run");
  const [ownOpen, setOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : ownOpen;
  const [campaignId, setCampaignId] = useState<string | null>(campaign?.id ?? null);
  const [step, setStep] = useState<Step>("destinations");
  const [picked, setPicked] = useState<string[] | null>(null);
  const [productMode, setProductMode] = useState<ProductMode>("none");
  const [products, setProducts] = useState<PickedProduct[]>([]);
  const [ideaSource, setIdeaSource] = useState<IdeaSource | null>(null);
  const [ideaIds, setIdeaIds] = useState<string[] | null>(null);
  // The brand's tomorrow: the Planner starts a plan at its first day's brand-local midnight (server planner.ts), and the
  // server checks the day against the brand's today..+60 days.
  const times = useBrandTimes(base);
  const { zones } = times;
  const first = brandDayFromNow(1, zones.brand);
  const [from, setFrom] = useState(first);
  const [perDestination, setPerDestination] = useState(2);
  const [bigOk, setBigOk] = useState(false);
  const [requestId, setRequestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workflowId, setWorkflowId] = useState<string | null>(null);
  // The caller's open and date as last seen (controlled mode), to start fresh in the render that opens it.
  const [seen, setSeen] = useState<{ open: boolean; date?: string }>({ open: false, date });

  const given = conns && typeof conns === "object" ? conns.list : null;
  // The page's list; ours when the page has none (or is still reading it). The role can't read them ("hidden", a 403)
  // or the read failed: every network's state is unknown.
  const unread = conns === "hidden" || conns === "failed";
  const own = useBrandData(base, "connections", pickConns as (d: never) => Connection[], canRun && open && !given && !unread);
  const list = given ?? own.data ?? (own.failed || unread ? null : undefined);
  // Read once per opening (no polling: the list only fills a dropdown, and its GET also reads each campaign's posts).
  const readCampaigns = canRun && open && perms.includes("brand.read");
  const campaignFetch = useCallback(() => request<{ campaigns: Campaign[] }>(`${base}/campaigns`).then(pickCampaigns), [base]);
  const campaignLoad = useLoad(readCampaigns ? campaignFetch : null);
  const campaignList = readCampaigns && campaignLoad.state.kind === "ready" ? campaignLoad.state.data : null;
  const campaigns = useMemo(() => campaignChoices(campaignList, campaign), [campaignList, campaign]);
  const hand = useBrandData(base, "agents", pickHand as (d: never) => boolean, canRun && open && perms.includes("agents.read")).data ?? false;
  // The best 100 open ideas and every shortlisted one (PLAN_IDEAS_PATHS): the best-100 list of every status missed
  // shortlisted ideas ranked under 100 planned or dismissed ones, and the wizard then fell back to a Scout run.
  const openIdeas = useBrandData(base, PLAN_IDEAS_PATHS.open, pickIdeas as (d: never) => Opportunity[], canRun && open).data;
  const shortIdeas = useBrandData(base, PLAN_IDEAS_PATHS.shortlisted, pickIdeas as (d: never) => Opportunity[], canRun && open).data;
  const ideas = useMemo(() => planIdeas(openIdeas, shortIdeas), [openIdeas, shortIdeas]);
  const workspaceId = workspaceIdOf(base);
  const scoutPrice = useRunPrice(canRun ? workspaceId : null, "scout");
  const planPrice = useRunPrice(canRun ? workspaceId : null, "planner");
  // Until the brand's zone arrives the days are the viewer's, which can be a day off the brand's at either end (review
  // L3): the schedule step waits for the zone, and a first day picked before it that the brand's range doesn't hold
  // (before its tomorrow or past its last day) moves to the brand's tomorrow once it lands.
  const zoneReady = times.zone !== undefined;
  if (zoneReady && presetStartDay(from, zones.brand) !== from) setFrom(first);

  const destinations = useMemo(() => (list === undefined ? null : destinationsFor(list, hand)), [list, hand]);
  // Ticked once the destinations are known (the filter's networks), then the person's.
  const chosenKeys = picked ?? (destinations ? preselectDestinations(destinations, filter, hand) : []);
  const chosen = destinations ? destinations.filter((d) => chosenKeys.includes(d.key) && selectable(d)) : [];
  const plannable = useMemo(() => plannableIdeas(ideas ?? [], presetIdeas), [ideas, presetIdeas]);
  const source: IdeaSource = productMode === "scout" || (ideas && !plannable.length) ? "scout" : (ideaSource ?? (plannable.some((o) => o.status === "SHORTLISTED") ? "mine" : "scout"));
  // Given ideas lose any waiting in a workflow (the opportunities list says so once read).
  const pickedIdeas = ideaIds ? presetIdeaIds(ideaIds, ideas, MAX_WORKFLOW_IDEAS) : plannable.filter((o) => o.status === "SHORTLISTED").slice(0, MAX_WORKFLOW_IDEAS).map((o) => o.id);
  const most = Math.max(1, Math.min(10, Math.floor(MAX_WORKFLOW_POSTS / Math.max(1, chosen.length))));
  const per = Math.min(perDestination, most);
  const bound = upperBound(chosen.length, per);
  const draftOnly = chosen.filter((d) => d.draftOnly);
  const several = useFeatureOn("multi-account");
  const copies = separateCopies(chosen);
  // The same list back: the limit is reached, so this one can't be ticked.
  const toggled = (d: Destination) => toggleDestination(chosenKeys, d, destinations ?? [], several);

  // A fresh wizard each time it opens: a new request id, the filter's networks and the presets, nothing else carried over.
  const reset = useCallback(() => {
    setStep("destinations");
    setPicked(null);
    setProductMode(product ? "manual" : "none");
    setProducts(product ? [product] : []);
    setIdeaSource(presetIdeas?.length ? "mine" : null);
    setIdeaIds(presetIdeas?.length ? [...presetIdeas] : null);
    // A calendar day the brand can still plan for (presetStartDay checks the server's bounds in the brand's zone), else its tomorrow.
    setFrom(presetStartDay(date, zones.brand));
    setCampaignId(campaign?.id ?? null);
    setPerDestination(2);
    setBigOk(false);
    setRequestId(newRequestId());
    setError(null);
    setWorkflowId(null);
  }, [presetIdeas, date, zones.brand, campaign, product]);
  const change = useCallback(
    (o: boolean) => {
      if (busy) return;
      if (o) reset();
      if (controlled) onOpenChange?.(o);
      else setOpen(o);
    },
    [busy, reset, controlled, onOpenChange],
  );
  // Opened by the caller (or given a new day while open): start fresh, as the button does, in this same render, so the
  // dialog never shows the last session for a frame (nor reads its workflow). Only on opening and a new day: a caller's
  // re-rendered ideaIds array must not reset the steps.
  if (controlled && (openProp !== seen.open || date !== seen.date)) {
    setSeen({ open: openProp, date });
    if (openProp) reset();
  }
  const withCampaign = campaigns.find((c) => c.id === campaignId) ?? null;

  if (!canRun) return null;

  const stepOk: Record<Step, boolean> = {
    destinations: chosen.length > 0,
    products: productMode !== "manual" || products.length > 0,
    ideas: source === "scout" || pickedIdeas.length > 0,
    schedule: !!from && zoneReady,
    start: bound <= LARGE_BATCH || bigOk,
  };
  const at = STEPS.indexOf(step);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      await ensureWorkLanguage(base);
      const body: StartWorkflowRequest = {
        requestId,
        source: origin,
        start: source === "scout" ? "scout" : "planner",
        targets: targetsFor(chosenKeys, destinations ?? []),
        productMode,
        ...(productMode === "manual" ? { productIds: products.map((p) => p.id) } : {}),
        ...(source === "mine" ? { ideaIds: pickedIdeas } : {}),
        ...(withCampaign ? { campaignId: withCampaign.id } : {}),
        schedule: { from, postsPerDestination: per },
      };
      const w = await startWorkflow(base, body);
      if (workspaceId) void loadPlanCredits(workspaceId, true);
      setWorkflowId(w.id);
    } catch (e) {
      if (!isRunCancelled(e)) setError(errorMessage(e, "Couldn't start the workflow. Try again."));
    } finally {
      setBusy(false);
    }
  }

  const accounts = new Map((list ?? []).map((c) => [c.id, c.displayName]));
  let body: ReactNode;
  // Started: the workflow's own dialog content (its header, progress, review and Continue in background) replaces the
  // steps. Closing it only hides it; reopening the wizard starts a fresh one, and the card keeps this workflow.
  if (workflowId) body = <WorkflowPanel base={base} workflowId={workflowId} canRun={canRun} accounts={accounts} onClose={() => change(false)} focusClose />;
  else if (step === "destinations") {
    body = !destinations ? (
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />Checking your connections…</p>
    ) : (
      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="mb-1 text-sm">Where should the posts go? {several ? `Up to ${MAX_WORKFLOW_TARGETS} accounts and networks.` : "One account per network."}</legend>
        {destinations.map((d) => (
          <label key={d.key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 text-sm hover:bg-muted has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
            <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={chosenKeys.includes(d.key)} disabled={!selectable(d) || toggled(d) === chosenKeys} onChange={() => setPicked(toggled(d))} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{d.label}</span>
              {d.account && <span className="truncate text-xs text-muted-foreground">{d.account}</span>}
            </span>
            <StatusBadge quiet tone={STATE_BADGE[d.state].tone}>{STATE_BADGE[d.state].label}</StatusBadge>
          </label>
        ))}
        {several && chosen.length >= MAX_WORKFLOW_TARGETS && (
          <p role="status" className="mt-1 text-xs text-muted-foreground">That is the most one workflow posts to: {MAX_WORKFLOW_TARGETS} accounts and networks. Untick one to choose another.</p>
        )}
        {copies && <p role="status" className="mt-1 text-xs text-muted-foreground">{COPIES_NOTE}</p>}
        {draftOnly.length > 0 && (
          <p role="status" className="mt-1 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
            {draftOnly.map((d) => (copies && d.account ? `${d.label} (${d.account})` : d.label)).join(", ")}: the posts are written and approved as usual, but nothing publishes them until the account is connected.
          </p>
        )}
      </fieldset>
    );
  } else if (step === "products") {
    body = (
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1 text-sm">Which products should the posts feature?</legend>
        <Radio name="products" checked={productMode === "none"} onChange={() => setProductMode("none")} title="Brand posts" note="About the brand: its craft, story and values. No product." />
        <Radio name="products" checked={productMode === "manual"} onChange={() => setProductMode("manual")} title="Choose products" note="Locked: the agents use only the products you choose, never others." />
        <Radio name="products" checked={productMode === "scout"} onChange={() => setProductMode("scout")} title="Let Scout recommend products" note="Scout suggests products from your catalogue for each idea, with a reason. You keep or remove them before anything is planned." />
        {productMode === "manual" && <ProductPicker base={base} value={products.map((p) => (p.id === product?.id ? product : p)) /* its name may land after the window opened */} onChange={setProducts} max={MAX_WORKFLOW_PRODUCTS} />}
      </fieldset>
    );
  } else if (step === "ideas") {
    const forced = productMode === "scout" ? "Scout recommends the products, so it finds the ideas too." : ideas && !plannable.length ? "You have no ideas to plan yet." : null;
    body = (
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1 text-sm">What should the posts be about?</legend>
        <Radio name="ideas" checked={source === "scout"} onChange={() => setIdeaSource("scout")} title="Find fresh ideas with Scout" note={`Scout looks for moments, trends and questions worth posting about. You keep the ones you like before anything is planned.${scoutPrice ? ` ${creditsText(scoutPrice)}.` : ""}`} />
        <Radio name="ideas" checked={source === "mine"} onChange={() => setIdeaSource("mine")} disabled={!!forced} title="Use ideas you have" note={forced ?? `Up to ${MAX_WORKFLOW_IDEAS} of your shortlisted or new ideas.`} />
        {source === "mine" && (
          <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto rounded-lg border border-border p-1">
            {plannable.map((o) => {
              const on = pickedIdeas.includes(o.id);
              const full = pickedIdeas.length >= MAX_WORKFLOW_IDEAS;
              return (
                <li key={o.id}>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                    <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={on} disabled={!on && full} onChange={() => setIdeaIds(on ? pickedIdeas.filter((x) => x !== o.id) : [...pickedIdeas, o.id])} />
                    <span className="flex min-w-0 flex-col">
                      <span>{o.title}</span>
                      <span className="text-xs text-muted-foreground">{o.status === "SHORTLISTED" ? "Shortlisted" : o.decision === "RECOMMEND" ? "New · Recommended" : "New · Scout advises hold"}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {campaigns.length > 0 && (
          <label className="mt-2 flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Plan for a campaign (optional)</span>
            <select value={withCampaign?.id ?? ""} onChange={(e) => setCampaignId(e.target.value || null)} className="h-9 rounded-control border border-control bg-background px-2 text-sm pointer-coarse:h-11">
              <option value="">No campaign</option>
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <span className="text-xs text-muted-foreground">Every post is for this campaign, the ideas&rsquo; posts too, and dated within its dates.</span>
          </label>
        )}
      </fieldset>
    );
  } else if (step === "schedule") {
    body = (
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">First day of the plan</span>
          <Input type="date" value={from} min={first} max={brandDayFromNow(MAX_WORKFLOW_START_DAYS, zones.brand)} onChange={(e) => setFrom(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Posts for each destination, at most</span>
          <select value={per} onChange={(e) => setPerDestination(Number(e.target.value))} className="h-9 rounded-control border border-control bg-background px-2 text-sm pointer-coarse:h-11">
            {Array.from({ length: most }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">
          The Planner dates each post over the 30 days from that day, on your preferred posting days and time (Settings, Time &amp; scheduling) or else each channel&rsquo;s usual days, and around the posts already on your calendar. You can change the time when you schedule each approved post.
        </p>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-3 text-sm">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
          <dt className="text-muted-foreground">Where</dt>
          <dd>{chosen.map((d) => `${d.label}${d.account ? ` (${d.account})` : ""}${d.draftOnly ? ": draft only" : ""}`).join(", ")}</dd>
          <dt className="text-muted-foreground">Products</dt>
          <dd>{productMode === "none" ? "Brand posts, no product" : productMode === "scout" ? "Recommended by Scout, for you to keep or remove" : products.map((p) => p.title).join(", ")}</dd>
          <dt className="text-muted-foreground">Ideas</dt>
          <dd>{source === "scout" ? "Fresh ideas from Scout, for you to choose" : plural(pickedIdeas.length, "idea")}</dd>
          {withCampaign && (
            <>
              <dt className="text-muted-foreground">Campaign</dt>
              <dd>{withCampaign.name}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Posts</dt>
          <dd>Up to {plural(bound, "post")} from {new Date(`${from}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" })}</dd>
          <dt className="text-muted-foreground">Price</dt>
          <dd>
            {source === "scout"
              ? <>{withPrice("Scout now", scoutPrice)}, then {withPrice("the Planner", planPrice)} when you keep the ideas. The rest is included.</>
              : <>{withPrice("The Planner", planPrice)}. The rest is included.</>}
          </dd>
        </dl>
        <p className="text-xs text-muted-foreground">The agents stop after each step for your approval of the whole batch: {source === "scout" ? "the ideas, " : ""}the plan, then the briefs. Each post then waits for your approval as usual. Nothing is published by itself.</p>
        {copies && <p className="text-xs text-muted-foreground">{COPIES_NOTE}</p>}
        {bound > LARGE_BATCH && (
          <label className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={bigOk} onChange={(e) => setBigOk(e.target.checked)} />
            <span>This can make up to {bound} posts, each with a brief, a draft and a check. Start a batch this large.</span>
          </label>
        )}
      </div>
    );
  }

  return (
    <>
      {controlled ? null : (
        <Button size="sm" variant={variant} onClick={() => change(true)} disabled={disabled}>
          <Sparkles aria-hidden="true" />
          <span className={labelClassName}>{label}</span>
        </Button>
      )}
      <Dialog open={open} onOpenChange={change}>
        <DialogContent className="wf-dialog sm:max-w-2xl" overlayClassName="wf-scrim">
          {!workflowId && (
            <DialogHeader>
              <DialogTitle>Create with agents</DialogTitle>
              <DialogDescription>{`Step ${at + 1} of ${STEPS.length}: ${STEP_LABEL[step]}`}</DialogDescription>
            </DialogHeader>
          )}
          {body}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!workflowId && (
            <DialogFooter className="gap-2">
              {at > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setStep(STEPS[at - 1]!)} disabled={busy}>
                  <ChevronLeft aria-hidden className="size-4" />
                  Back
                </Button>
              )}
              {step === "start" ? (
                <Button size="sm" onClick={() => void start()} disabled={busy || !STEPS.every((s) => stepOk[s])}>
                  {busy && <LoaderCircle aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />}
                  {withPrice(source === "scout" ? "Start with Scout" : "Start planning", source === "scout" ? scoutPrice : planPrice)}
                </Button>
              ) : (
                <Button size="sm" onClick={() => setStep(STEPS[at + 1]!)} disabled={!stepOk[step]}>Next</Button>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
