"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { day } from "@/components/admin/ui";
import { useAsk } from "@/components/admin/use-ask";
import { settingsApi } from "@/components/settings/api";
import { ConfirmDialog } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { toast } from "@/components/ui/toast";
import { planName } from "@/lib/plan-name";
import type { AdminPlanOption, AdminSubscription } from "@/shared";

/** The radio for no plan; plan ids are never empty. */
const NONE = "";
const credits = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "credit" : "credits"}`;

type Facts = { to: AdminPlanOption | null; last: AdminSubscription | null; balance: number; unlimited: boolean };

// The sentences below are the server's rules: change both together. What a plan unlocks is every caller of requirePlan;
// the credits are setPlan (server/services/subscriptions.ts).

/**
 * The period and the credits of a new plan (owner 2026-12-15). Inside a period, a canceled plan's too, the period goes
 * on and a plan adds only what it gives above the credits already added; otherwise a new period starts with all of them.
 */
function periodAndCredits(to: AdminPlanOption, last: AdminSubscription | null, balance: number): string[] {
  const name = planName(to.id);
  const n = (v: number) => v.toLocaleString("en");
  if (!last || Date.parse(last.periodEnd) <= Date.now()) {
    return [
      `${name} starts a new 30-day period today and renews by itself until you change or cancel it.`,
      `${credits(to.credits)} are added now, on top of the ${n(balance)} it has, and ${n(to.credits)} more at each renewal.`,
    ];
  }
  const more = to.credits - last.granted;
  return [
    `${name} continues the 30-day period that runs until ${day(last.periodEnd)}, then renews by itself until you change or cancel it.`,
    `${more > 0 ? `${credits(more)} are added now, on top of the ${n(balance)} it has: the difference from the ${n(last.granted)} already added this period.` : `No credits are added or taken away now: this period’s ${n(last.granted)} were already added.`} From the next renewal it gets ${n(to.credits)} each time.`,
  ];
}

/** What the change does, in the order it matters. `last`: the plan it has, or had. */
function effects({ to, last, balance, unlimited }: Facts): string[] {
  const from = last?.status === "ACTIVE" ? planName(last.plan) : null;
  if (!to) {
    const again = last && Date.parse(last.periodEnd) > Date.now() ? ` Setting the same plan again before ${day(last.periodEnd)} continues its period and adds no new credits.` : "";
    return [
      `The ${from} plan ends now, not at the end of its period.`,
      unlimited ? "Nothing stops working: this workspace has unlimited credits and needs no plan." : "From then on the workspace can’t make videos, reels or photoshoots, clone a voice, or plan posts and its calendar. The automatic monthly calendar stops too.",
      unlimited ? "No more plan credits are added." : `The ${credits(balance)} it has ${balance === 1 ? "stays" : "stay"} and can still be used for what doesn’t need a plan, such as site audits. No more plan credits are added.${again}`,
    ];
  }
  return [
    ...(unlimited ? ["This workspace has unlimited credits, so it can already do everything a plan allows."]
      : from ? [] : ["The workspace can make videos, reels and photoshoots, clone a voice, and plan posts and its calendar. The automatic monthly calendar runs too, where it is turned on."]),
    ...(from ? [`The ${from} plan ends now.`] : []),
    ...periodAndCredits(to, last, balance),
    "No payment is taken: payments aren’t recorded here yet.",
  ];
}

/** Change or cancel one workspace's plan, with what that does said before it is confirmed. `subscription`: the plan it has or had. */
export function ChangePlan({ workspace, subscription, credits: balance, unlimited = false, plans }: { workspace: { id: string; name: string }; subscription: AdminSubscription | null; credits: number; unlimited?: boolean; plans: AdminPlanOption[] }) {
  const router = useRouter();
  const { ask, run, sending, key, dialog } = useAsk();
  const now = subscription?.status === "ACTIVE" ? subscription.plan : NONE;
  const [choice, setChoice] = useState(now);
  const same = choice === now;
  const to = plans.find((p) => p.id === choice) ?? null;

  async function change() {
    const result = await settingsApi.setWorkspacePlan(workspace.id, to?.id ?? null);
    toast({ title: to ? `${workspace.name} is on ${planName(to.id)}` : `${workspace.name} has no plan now`, detail: `It has ${credits(result.credits)} now.`, tone: "success" });
    router.refresh();
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Change plan of ${workspace.name}`}
        onClick={() => {
          setChoice(now);
          ask();
        }}
      >
        Change plan
      </Button>
      <ConfirmDialog
        key={key}
        {...dialog}
        title="Change plan"
        description={`Choose a plan for ${workspace.name}.`}
        confirmLabel={same ? "Change plan" : to ? `Change to ${planName(to.id)}` : "Cancel the plan"}
        cancelLabel="Close"
        confirmVariant={same || to ? "default" : "destructive"}
        confirmDisabled={same}
        onConfirm={() => run(change)}
      >
        <ChoiceCards
          legend="Plan"
          name="plan"
          value={choice}
          onChange={(v) => sending() || setChoice(v)}
          options={[...plans.map((p) => ({ value: p.id, title: planName(p.id), description: `${credits(p.credits)} every 30 days` })), { value: NONE, title: "No plan", description: "No plan credits" }]}
        />
        {/* Read out as the choice changes. */}
        <div aria-live="polite" className="text-sm">
          {same ? (
            <p className="text-muted-foreground">This is what {workspace.name} has now.</p>
          ) : (
            <ul className="flex list-disc flex-col gap-2 pl-5 text-pretty">
              {effects({ to, last: subscription, balance, unlimited }).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      </ConfirmDialog>
    </>
  );
}
