"use client";

import { useEffect, useRef, useState, type CSSProperties, type ToggleEvent } from "react";
import { Coins } from "lucide-react";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { SHELL_STROKE, tool } from "@/components/shell/icon";
import { popoverPlacement } from "@/components/shell/notification-bell";
import { useCredits, usePlan } from "@/components/shell/use-plan-credits";
import { Button } from "@/components/ui/button";
import { creditsLabel } from "@/lib/plan-credits";
import { cn } from "@/lib/utils";

/** The balance popover: the top bar's More menu opens it too, where the chip is hidden. */
export const CREDITS_POPOVER_ID = "credits-popover";

/**
 * The workspace's balance in the top bar; its native popover (light dismiss and Escape for free) says what the credits are.
 * `className` goes on the chip only: hiding it keeps the popover, so the More menu can still open (and focus) it.
 * It opens under the chip, or under More where the chip is hidden (`.popover-motion` in globals.css).
 * `base`: the open brand's API path, whose day the renewal date is shown in (null: the viewer's).
 */
export function CreditsChip({ workspaceId, base, className }: { workspaceId: string; base: string | null; className?: string }) {
  const { fmt } = useBrandTimes(base);
  const { credits, failed, reload } = useCredits(workspaceId);
  const { plan, unlimited } = usePlan(workspaceId);
  const label = creditsLabel(credits, unlimited);
  const chip = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<CSSProperties>();
  const measure = () => {
    const at = chip.current?.offsetWidth ? chip.current : document.querySelector("[data-top-more]");
    if (at) setPlace(popoverPlacement(at.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, 288));
  };
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);
  const onBeforeToggle = (e: ToggleEvent<HTMLDivElement>) => {
    const opening = e.newState === "open";
    if (opening) measure();
    // Closed from the keyboard: at once, as the menus.
    else e.currentTarget.toggleAttribute("data-instant", !!document.activeElement?.matches(":focus-visible"));
    setOpen(opening);
  };
  return (
    <>
      <button ref={chip} type="button" popoverTarget={CREDITS_POPOVER_ID} className={cn(tool, className)}>
        <Coins className="size-5" strokeWidth={SHELL_STROKE} aria-hidden="true" />
        <span className="tabular-nums">{label}</span>
      </button>
      {/* tabIndex -1: opened from the More menu, which has no invoker, it takes focus so it is announced and Tab reaches "Try again". */}
      <div id={CREDITS_POPOVER_ID} popover="auto" tabIndex={-1} onBeforeToggle={onBeforeToggle} style={place} className="popover-motion inset-auto m-0 origin-top-right rounded-2xl border border-border bg-popover p-4 text-sm shadow-lg outline-none">
        <p className="text-lg font-medium tabular-nums text-popover-foreground">{label}</p>
        <p className="mt-1 text-muted-foreground">Shared by every business in this workspace.</p>
        <p className="mt-3 text-popover-foreground">
          {unlimited
            ? "Unlimited (test workspace)"
            : plan
              ? `${plan.id} plan, renews ${fmt(plan.renewsAt, "date")}`
              : "No plan yet. Plans aren't on sale yet."}
        </p>
        {failed && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <p role="alert" className="text-destructive">Couldn&apos;t read the balance.</p>
            <Button variant="outline" size="sm" onClick={() => void reload()}>
              Try again
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
