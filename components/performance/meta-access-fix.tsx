"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, LoaderCircle } from "lucide-react";
import { errorMessage, request, settingsApi } from "@/components/settings/api";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { brandApi } from "@/lib/data-api";
import type { MetaAdAccountsDto } from "@/shared";

/** What Meta says about the account now. `unknown`: it couldn't be asked, so the steps cover every cause. */
export type AccessState = { kind: "readable" | "payment" | "missing"; accountId: string } | { kind: "unknown"; message: string };

export function accessOf(d: MetaAdAccountsDto): AccessState {
  const account = d.accounts.find((a) => a.id === d.connectionAccountId);
  return { kind: !account ? "missing" : account.note ? "payment" : "readable", accountId: d.connectionAccountId };
}

const PAY = "In Ads Manager, open Billing & payments and pay the amount that is due.";
const SYNC = "Come back here and press Sync now.";
const ACCESS = ["In Ads Manager, check that the account is open, not disabled or closed.", "In Connections, reconnect Meta Ads with a login that can see this account, and tick it."];

export const ADVICE: Record<AccessState["kind"], { found: string; steps: string[] }> = {
  payment: { found: "Payment is due on this ad account. Until it's paid, reading its numbers can be refused.", steps: [PAY, SYNC] },
  missing: { found: "The connected Meta login can't see this ad account as active.", steps: [...ACCESS, SYNC] },
  readable: { found: "Meta lets us read this account now.", steps: ["Press Sync now to carry on from where it stopped."] },
  unknown: { found: "We couldn't check the account with Meta just now. These steps cover the usual causes.", steps: [PAY, ...ACCESS, SYNC] },
};

/**
 * Meta refused the last sync of the ad account: one line, and a popup that asks Meta about the account when it opens
 * (one live read; the server allows 10 a minute) and gives the steps for what it finds. The check is for people who
 * manage connections; others are told who to ask. `account`: the source's name, which is its connection's too; with
 * several connections and no match nothing is guessed.
 */
export function MetaAccessFix({ workspaceId, brandId, account, canManage, onSync }: { workspaceId: string; brandId: string; account: string | null; canManage: boolean; onSync: () => void }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<AccessState | null>(null);

  const check = async () => {
    setState(null);
    try {
      const { connections } = await settingsApi.connections(workspaceId, brandId);
      const meta = connections.filter((c) => c.provider === "META_ADS" && c.status !== "REVOKED");
      const named = meta.filter((c) => c.displayName === account);
      const conn = named.length === 1 ? named[0] : meta.length === 1 ? meta[0] : null;
      if (!conn) return setState({ kind: "unknown", message: "" });
      setState(accessOf(await request<MetaAdAccountsDto>(`${brandApi(workspaceId, brandId)}/meta-ads/accounts?connectionId=${encodeURIComponent(conn.id)}`)));
    } catch (e) {
      setState({ kind: "unknown", message: errorMessage(e, "") });
    }
  };
  const change = (next: boolean) => {
    setOpen(next);
    if (next && canManage) void check();
  };

  const advice = state ? ADVICE[state.kind] : null;
  const manager = state && state.kind !== "unknown" ? `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(state.accountId.replace(/^act_/, ""))}` : "https://adsmanager.facebook.com/";
  return (
    <Dialog open={open} onOpenChange={change}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-warning">
        Meta refused the last sync, so newer days are missing.
        <DialogTrigger asChild>
          <Button size="sm" variant="outline" className="print:hidden">How to fix it</Button>
        </DialogTrigger>
      </p>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Fix Meta Ads</DialogTitle>
          <DialogDescription>{account ? `Meta refused the last sync of ${account}.` : "Meta refused the last sync."} The numbers you already have are kept.</DialogDescription>
        </DialogHeader>
        {!canManage ? (
          <p className="text-sm">Ask a workspace owner to check the ad account in Meta and its connection here.</p>
        ) : (
          <div role="status" aria-live="polite" className="flex flex-col gap-4 text-sm">
            {!state || !advice ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
                Checking the account with Meta…
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-1">
                  <p className="font-medium">{advice.found}</p>
                  {state.kind === "unknown" && state.message ? <p className="text-muted-foreground">{state.message}</p> : null}
                </div>
                <ol className="flex list-decimal flex-col gap-2 pl-5 marker:text-muted-foreground">
                  {advice.steps.map((s) => <li key={s} className="pl-1">{s}</li>)}
                </ol>
              </>
            )}
          </div>
        )}
        {canManage && state ? (
          <DialogFooter>
            {state.kind === "missing" || state.kind === "unknown" ? <Link href="/connections" className={buttonVariants({ variant: "outline" })}>Open Connections</Link> : null}
            {state.kind !== "readable" ? (
              <a href={manager} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
                Open Ads Manager <ExternalLink aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : null}
            <Button onClick={() => { setOpen(false); onSync(); }}>Sync now</Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
