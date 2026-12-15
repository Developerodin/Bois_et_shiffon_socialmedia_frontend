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

// The sentences below are the server's rules: change both together. What a plan unlocks is every caller of requirePlan;
// the credits are setPlan and grantPeriod (server/services/subscriptions.ts).

/**
 * The period and the credits of a new plan (owner 2026-12-15). Inside a period, a canceled plan's too, the period goes
 * on and only what its credits lack up to the new plan's is added; otherwise a new period starts with all of them.
 */
function periodAndCredits(to: AdminPlanOption, last: AdminSubscription | null, plans: AdminPlanOption[]): string {
  if (!last || Date.parse(last.periodEnd) <= Date.now()) return `Starts a new 30-day period today and adds ${credits(to.credits)}.`;
  const ends = day(last.periodEnd);
  const more = to.credits - last.granted;
  if (more > 0) return `Adds ${credits(more)} now. The period still ends on ${ends}.`;
  if (to.id === last.plan) return `The plan continues until ${ends}. No credits are added.`;
  if (to.credits < (plans.find((p) => p.id === last.plan)?.credits ?? 0)) return `No credits are added or taken away. The period still ends on ${ends}, and the next one adds ${credits(to.credits)}.`;
  return "No credits are added: this period already had them.";
}

/** What the change does, in the order it matters. `last`: the plan it has, or had. */
function effects(to: AdminPlanOption | null, last: AdminSubscription | null, unlimited: boolean, plans: AdminPlanOption[]): string[] {
  if (!to) {
    return [
      "The plan stops now. The workspace keeps its credits, and no more are added.",
      ...(unlimited
        ? ["Nothing stops working: this workspace has unlimited credits and needs no plan."]
        : [
            "From then on the workspace can’t make videos, reels or photoshoots, clone a voice, or plan posts and its calendar. The automatic monthly calendar stops too.",
            "Its credits can still be used for what doesn’t need a plan, such as site audits.",
          ]),
    ];
  }
  return [
    periodAndCredits(to, last, plans),
    "It renews by itself every 30 days until you change or cancel it.",
    ...(unlimited ? ["This workspace has unlimited credits, so it can already do everything a plan allows."]
      : last?.status === "ACTIVE" ? [] : ["The workspace can make videos, reels and photoshoots, clone a voice, and plan posts and its calendar. The automatic monthly calendar runs too, where it is turned on."]),
    "No payment is taken: payments aren’t recorded here yet.",
  ];
}

/** Change or cancel one workspace's plan, with what that does said before it is confirmed. `subscription`: the plan it has or had. */
export function ChangePlan({ workspace, subscription, unlimited = false, plans }: { workspace: { id: string; name: string }; subscription: AdminSubscription | null; unlimited?: boolean; plans: AdminPlanOption[] }) {
  const router = useRouter();
  const { ask, run, sending, key, dialog } = useAsk();
  const now = subscription?.status === "ACTIVE" ? subscription.plan : NONE;
  // Null until something is picked, so an untouched dialog follows the plan when newer data arrives.
  const [picked, setPicked] = useState<string | null>(null);
  const choice = picked ?? now;
  const same = choice === now;
  const to = plans.find((p) => p.id === choice) ?? null;

  async function change() {
    const result = await settingsApi.setWorkspacePlan(workspace.id, to?.id ?? null);
    // The dialog's sentences come from the page as it was last read; this is what the server did.
    const period = to && result.subscription ? ` The plan’s credits for the period that ends on ${day(result.subscription.periodEnd)}: ${result.subscription.granted.toLocaleString("en")}.` : "";
    toast({ title: to ? `${workspace.name} is on ${planName(to.id)}` : `${workspace.name} has no plan now`, detail: `It has ${credits(result.credits)} now.${period}`, tone: "success" });
    router.refresh();
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Change plan of ${workspace.name}`}
        onClick={() => {
          setPicked(null);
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
          onChange={(v) => sending() || setPicked(v)}
          options={[...plans.map((p) => ({ value: p.id, title: planName(p.id), description: `${credits(p.credits)} every 30 days` })), { value: NONE, title: "No plan", description: "No plan credits" }]}
        />
        {/* Read out as the choice changes. */}
        <div aria-live="polite" className="text-sm [overflow-wrap:anywhere]">
          {same ? (
            <p className="text-muted-foreground">This is what {workspace.name} has now.</p>
          ) : (
            <ul className="flex list-disc flex-col gap-2 pl-5 text-pretty">
              {effects(to, subscription, unlimited, plans).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      </ConfirmDialog>
    </>
  );
}
