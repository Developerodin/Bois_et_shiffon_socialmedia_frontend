import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A Settings tab's root. Each tab renders its own (so /connections, which renders ConnectionsTab, needs nothing and
 * nothing nests twice). It is the `settings` container: layout inside a tab follows the tab's width with named
 * literals (`@3xl/settings:`), never the viewport, since the tab is narrower at 1280 (assistant docked) than at 1024.
 */
export function SettingsTab({ intro, className, children }: { intro?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn("@container/settings flex min-w-0 flex-col gap-5", className)}>
      {intro ? <p className="max-w-prose text-sm text-muted-foreground">{intro}</p> : null}
      {children}
    </div>
  );
}
