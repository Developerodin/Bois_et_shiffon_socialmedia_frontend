"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { PickProvider } from "@/components/settings/pick-source-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { knownProblem } from "@/lib/known-problem";
import { cn } from "@/lib/utils";
import { PROBLEM_LINKS, problemText, type AccountProblemId, type ProblemButton } from "@/shared";

/**
 * Why a sync or a connection doesn't work: the cause's sentence and "How to fix it", a window with its steps and
 * buttons (shared ACCOUNT_PROBLEMS). Nothing is asked of the provider: the sync stored the cause, and Sync now checks
 * again. A cause with no steps has no window; someone who can't manage connections is told who to ask. For a cause
 * knownProblem knows; the caller shows the server's own words otherwise.
 * `provider` and `date`: the name and the day in the sentence. `asOf`: when the last sync ended, as text. `account`: which of several.
 * `pick`: the choice Connections opens for "choose"; null: this is that choice, so no button to it. `onSync`, `onReconnect`: left out where the page can't do it
 * (Sync now isn't offered; Reconnect links to Connections). `adAccount`: finds the Meta ad account's id ("act_123") when
 * the window opens, so Open Ads Manager opens that account. `connecting`: another connect is under way. `onGone`: the
 * problem went away while its window was open, and its button with it: the page puts the focus somewhere near. `children`: more words after the sentence.
 * `live`: the cause comes from a read made just now, not from a sync: `onSync` reads again and is called Try again.
 */
export function FixProblem({ cause, provider, canManage, date, asOf, account, adAccount, pick, syncing = false, onSync, connecting = false, onReconnect, onGone, live = false, className, children }: {
  cause: AccountProblemId;
  provider: string;
  canManage: boolean;
  date?: string;
  asOf?: string;
  account?: string | null;
  adAccount?: () => Promise<string | undefined>;
  pick?: PickProvider | null;
  syncing?: boolean;
  onSync?: () => void;
  connecting?: boolean;
  onReconnect?: () => void;
  onGone: () => void;
  live?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [adsManager, setAdsManager] = useState<string>(PROBLEM_LINKS.adsManager.url);
  const trigger = useRef<HTMLButtonElement>(null);
  const next = useRef<(() => void) | null>(null);
  const { steps: all, buttons } = knownProblem(cause) ?? { steps: [], buttons: [] };
  // No step for a button this person doesn't have.
  const steps = (onSync ? all : all.filter((s) => !/press sync now/i.test(s))).map((s) => (live ? s.replace("Sync now", "Try again") : s));
  const text = problemText(cause, provider, date);
  /** Done once the window has closed and the focus is back on its button: a dialog the action opens returns it there. */
  const closeThen = (action: () => void) => () => {
    next.current = action;
    setOpen(false);
  };
  const change = (to: boolean) => {
    setOpen(to);
    if (!to || !adAccount || !buttons.includes("adsManager")) return;
    adAccount().then(
      (id) => {
        const digits = /^(?:act_)?(\d+)$/.exec(id ?? "")?.[1];
        setAdsManager(digits ? `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${digits}` : PROBLEM_LINKS.adsManager.url);
      },
      () => setAdsManager(PROBLEM_LINKS.adsManager.url),
    );
  };

  const shown = buttons.filter((b) => (b === "sync" ? onSync : b !== "choose" || pick !== null));
  const button = (b: ProblemButton, i: number) => {
    const variant = i === shown.length - 1 ? "default" : "outline";
    if (b === "sync") return <Button key={b} variant={variant} disabled={syncing} onClick={closeThen(onSync!)}>{live ? "Try again" : syncing ? "Syncing…" : "Sync now"}</Button>;
    if (b === "choose") return <Link key={b} href={pick ? `/connections?pick=${pick}` : "/connections"} className={buttonVariants({ variant })}>Choose in Connections</Link>;
    if (b === "reconnect" || b === "connections")
      return onReconnect ? <Button key={b} variant={variant} disabled={connecting} onClick={closeThen(onReconnect)}>Reconnect</Button> : <Link key={b} href="/connections" className={buttonVariants({ variant })}>Reconnect in Connections</Link>;
    return (
      <a key={b} href={b === "adsManager" ? adsManager : PROBLEM_LINKS[b].url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant })}>
        {PROBLEM_LINKS[b].label} <ExternalLink aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    );
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1", className)}>
        <span>
          {text}
          {children}
          {steps.length && !canManage ? " Ask someone who manages connections." : null}
        </span>
        {steps.length && canManage ? (
          <DialogTrigger asChild>
            <Button ref={trigger} size="sm" variant="outline" className="text-foreground print:hidden">
              How to fix it{account ? <span className="sr-only">: {account}</span> : null}
            </Button>
          </DialogTrigger>
        ) : null}
      </p>
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (trigger.current) trigger.current.focus();
          else onGone();
          next.current?.();
          next.current = null;
        }}
      >
        <DialogHeader>
          <DialogTitle>How to fix it</DialogTitle>
          <DialogDescription className="font-medium text-foreground">{text}</DialogDescription>
          {asOf || account ? (
            <p className="text-sm text-muted-foreground">{asOf ? `${account ? `${account}, as` : "As"} of the last sync, ${asOf}. What we read before is kept.` : account}</p>
          ) : null}
        </DialogHeader>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm marker:text-muted-foreground">
          {steps.map((s) => <li key={s} className="pl-1">{s}</li>)}
        </ol>
        {shown.length ? <DialogFooter className="sm:flex-wrap">{shown.map(button)}</DialogFooter> : null}
      </DialogContent>
    </Dialog>
  );
}
