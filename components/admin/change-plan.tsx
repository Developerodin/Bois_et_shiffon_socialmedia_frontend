"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { settingsApi } from "@/components/settings/api";
import { rememberFocus } from "@/components/settings/return-focus";
import { ConfirmDialog } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { toast } from "@/components/ui/toast";
import { planName } from "@/lib/plan-name";
import type { AdminPlanOption } from "@/shared";

/** The radio for no plan; plan ids are never empty. */
const NONE = "";
const credits = (n: number) => `${n.toLocaleString("en")} ${n === 1 ? "credit" : "credits"}`;

/**
 * What the change does, in the order it matters. These are the server's rules (setPlan, server/services/subscriptions.ts):
 * change both together.
 */
function effects(to: AdminPlanOption | null, from: string | null, balance: number): string[] {
  if (!to) {
    return [
      `The ${planName(from!)} plan ends now, not at the end of its period.`,
      "From then on the workspace can’t make videos or generate its posts calendar.",
      `The ${credits(balance)} it has ${balance === 1 ? "stays" : "stay"} and can still be used. No more plan credits are added.`,
    ];
  }
  return [
    ...(from ? [`The ${planName(from)} plan ends now.`] : ["The workspace can make videos and generate its posts calendar."]),
    `${planName(to.id)} starts a new 30-day period today and renews by itself until you change or cancel it.`,
    `${credits(to.credits)} are added now, on top of the ${balance.toLocaleString("en")} it has, and again at each renewal. If this plan’s credits were already added today, they aren’t added twice.`,
    "No payment is taken: payments aren’t recorded here yet.",
  ];
}

/** Change or cancel one workspace's plan, with what that does said before it is confirmed. `plan`: the active one, or null. */
export function ChangePlan({ workspace, plan, credits: balance, plans }: { workspace: { id: string; name: string }; plan: string | null; credits: number; plans: AdminPlanOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(plan ?? NONE);
  const restoreFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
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
          restoreFocus.current = rememberFocus("content");
          setChoice(plan ?? NONE);
          setOpen(true);
        }}
      >
        Change plan
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Change plan"
        description={`Choose a plan for ${workspace.name}.`}
        confirmLabel={same ? "Change plan" : to ? `Change to ${planName(to.id)}` : "Cancel the plan"}
        cancelLabel="Close"
        confirmVariant={same || to ? "default" : "destructive"}
        confirmDisabled={same}
        onConfirm={change}
        onCloseAutoFocus={() => restoreFocus.current?.()}
      >
        <ChoiceCards
          legend="Plan"
          name="plan"
          value={choice}
          onChange={setChoice}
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
