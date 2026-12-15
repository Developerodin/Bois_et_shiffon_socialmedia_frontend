"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAsk } from "@/components/admin/use-ask";
import { settingsApi } from "@/components/settings/api";
import { ConfirmDialog } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { toast } from "@/components/ui/toast";
import { planName } from "@/lib/plan-name";
import type { AdminPlanOption } from "@/shared";

/** The radio for no plan; plan ids are never empty. */
const NONE = "";
const credits = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "credit" : "credits"}`;

// The sentences below are the server's rules: change both together. What a plan unlocks is every caller of requirePlan;
// the credits are setPlan and grantRef (server/services/subscriptions.ts).

/** When a plan's credits are added, the same plan set again included (its credits are keyed by the UTC day its period starts). */
const creditsAdded = (to: AdminPlanOption, balance: number) => [
  `${credits(to.credits)} are added now, on top of the ${balance.toLocaleString("en")} it has, and again at each renewal.`,
  "Setting the same plan again on the day its period started adds nothing more. From the next day it adds its credits again. The day changes at 00:00 UTC.",
];
/** They skip the plan check and are never charged; the server doesn't say which workspaces they are. */
const UNLIMITED = "Test workspaces with unlimited credits can do all of this without a plan.";

/** What the change does, in the order it matters. */
function effects(to: AdminPlanOption | null, from: string | null, balance: number): string[] {
  if (!to) {
    return [
      `The ${planName(from!)} plan ends now, not at the end of its period.`,
      "From then on the workspace can’t make videos, reels or photoshoots, clone a voice, or plan posts and its calendar. The automatic monthly calendar stops too.",
      UNLIMITED,
      `The ${credits(balance)} it has ${balance === 1 ? "stays" : "stay"} and can still be used for what doesn’t need a plan, such as site audits. No more plan credits are added.`,
    ];
  }
  return [
    ...(from ? [`The ${planName(from)} plan ends now.`] : ["The workspace can make videos, reels and photoshoots, clone a voice, and plan posts and its calendar. The automatic monthly calendar runs too, where it is turned on.", UNLIMITED]),
    `${planName(to.id)} starts a new 30-day period today and renews by itself until you change or cancel it.`,
    ...creditsAdded(to, balance),
    "No payment is taken: payments aren’t recorded here yet.",
  ];
}

/** Change or cancel one workspace's plan, with what that does said before it is confirmed. `plan`: the active one, or null. */
export function ChangePlan({ workspace, plan, credits: balance, plans }: { workspace: { id: string; name: string }; plan: string | null; credits: number; plans: AdminPlanOption[] }) {
  const router = useRouter();
  const { ask, run, sending, key, dialog } = useAsk();
  const [choice, setChoice] = useState(plan ?? NONE);
  const same = choice === (plan ?? NONE);
  const to = plans.find((p) => p.id === choice) ?? null;

  async function change() {
    const now = await settingsApi.setWorkspacePlan(workspace.id, to?.id ?? null);
    toast({ title: to ? `${workspace.name} is on ${planName(to.id)}` : `${workspace.name} has no plan now`, detail: `It has ${credits(now.credits)} now.`, tone: "success" });
    router.refresh();
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Change plan of ${workspace.name}`}
        onClick={() => {
          setChoice(plan ?? NONE);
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
              {effects(to, plan, balance).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      </ConfirmDialog>
    </>
  );
}
