"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { PickProvider } from "@/components/settings/pick-source-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ACCOUNT_PROBLEMS, PROBLEM_LINKS, problemText, type AccountProblemId, type ProblemButton } from "@/shared";

/** A stored cause's steps and buttons; undefined for none, or one this version doesn't know (a newer server's). */
export const knownProblem = (cause: AccountProblemId | undefined): { steps: readonly string[]; buttons: readonly ProblemButton[] } | undefined =>
  cause && Object.hasOwn(ACCOUNT_PROBLEMS, cause) ? ACCOUNT_PROBLEMS[cause] : undefined;

/**
 * Why a sync or a connection doesn't work: the cause's sentence and "How to fix it", a window with its steps and
 * buttons (shared ACCOUNT_PROBLEMS). Nothing is asked of the provider: the sync stored the cause, and Sync now checks
 * again. A cause with no steps has no window; someone who can't manage connections is told who to ask. For a cause
 * knownProblem knows; the caller shows the server's own words otherwise.
 * `provider`: the name in the sentence. `asOf`: when the last sync ended, as text. `account`: which of several.
 * `pick`: the choice Connections opens for "choose". `onSync`, `onReconnect`: left out where the page can't do it
 * (Sync now isn't offered; Reconnect links to Connections). `children`: more words after the sentence.
 */
export function FixProblem({ cause, provider, canManage, asOf, account, pick, syncing = false, onSync, onReconnect, className, children }: {
  cause: AccountProblemId;
  provider: string;
  canManage: boolean;
  asOf?: string;
  account?: string | null;
  pick?: PickProvider;
  syncing?: boolean;
  onSync?: () => void;
  onReconnect?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Done once the window has closed, so a dialog it opens (Shopify's) gives the focus back to the button here.
  const next = useRef<(() => void) | undefined>(undefined);
  const { steps, buttons } = knownProblem(cause) ?? { steps: [], buttons: [] };
  const text = problemText(cause, provider);
  const closeThen = (action: () => void) => () => {
    next.current = action;
    setOpen(false);
  };

  const shown = buttons.filter((b) => b !== "sync" || onSync);
  const button = (b: ProblemButton, i: number) => {
    const variant = i === shown.length - 1 ? "default" : "outline";
    if (b === "sync") return <Button key={b} variant={variant} disabled={syncing} onClick={closeThen(onSync!)}>{syncing ? "Syncing…" : "Sync now"}</Button>;
    if (b === "choose") return <Link key={b} href={pick ? `/connections?pick=${pick}` : "/connections"} className={buttonVariants({ variant })}>Choose in Connections</Link>;
    if (b === "reconnect" || b === "connections")
      return onReconnect ? <Button key={b} variant={variant} onClick={closeThen(onReconnect)}>Reconnect</Button> : <Link key={b} href="/connections" className={buttonVariants({ variant })}>Open Connections</Link>;
    return (
      <a key={b} href={PROBLEM_LINKS[b].url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant })}>
        {PROBLEM_LINKS[b].label} <ExternalLink aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", className)}>
        <span>
          {text}
          {children}
          {steps.length && !canManage ? " Ask someone who manages connections." : null}
        </span>
        {steps.length && canManage ? (
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" className="text-foreground print:hidden">
              How to fix it{account ? <span className="sr-only">: {account}</span> : null}
            </Button>
          </DialogTrigger>
        ) : null}
      </p>
      <DialogContent
        onCloseAutoFocus={() => {
          next.current?.();
          next.current = undefined;
        }}
      >
        <DialogHeader>
          <DialogTitle>How to fix it</DialogTitle>
          <DialogDescription className="font-medium text-foreground">{text}</DialogDescription>
          {asOf ? <p className="text-sm text-muted-foreground">{account ? `${account}, as` : "As"} of the last sync, {asOf}. What we read before is kept.</p> : null}
        </DialogHeader>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm marker:text-muted-foreground">
          {steps.map((s) => <li key={s} className="pl-1">{s}</li>)}
        </ol>
        {shown.length ? <DialogFooter className="sm:flex-wrap">{shown.map(button)}</DialogFooter> : null}
      </DialogContent>
    </Dialog>
  );
}
