"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { StatusBadge } from "@/components/ui/status-badge";
import { ApiError, errorMessage, settingsApi, type MetaLoginSaved } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";

const accounts = (n: number) => `${n} Meta Ads account${n === 1 ? "" : "s"}`;

/** What a saved choice did, for the Connections banner. */
export function metaSavedText({ connected, kept, disconnected }: MetaLoginSaved) {
  return [
    connected ? `Connected ${accounts(connected)}.` : null,
    kept ? `${accounts(kept)} kept the system user token.` : null,
    disconnected ? `Disconnected ${accounts(disconnected)}.` : null,
  ].filter(Boolean).join(" ");
}

/**
 * The last step of a Meta Ads login: tick the ad accounts this brand uses. Opens with the connected ones ticked; one
 * left unticked is disconnected on Save, named before that. Nothing is saved until Save: closing it any other way
 * cancels the login on the server. A press outside does nothing, since the login would be lost with it.
 */
export function MetaAccountsDialog({ workspaceId, brandId, login, onClose, onSaved, onConnectAgain }: {
  workspaceId: string;
  brandId: string;
  /** The callback's `metaLogin`. */
  login: string;
  onClose: () => void;
  onSaved: (saved: MetaLoginSaved) => void;
  onConnectAgain: () => void;
}) {
  const [gone, setGone] = useState(false);
  const fetcher = useCallback(
    () => settingsApi.metaLogin(workspaceId, brandId, login).catch((e: unknown) => {
      if (!(e instanceof ApiError && e.status === 410)) throw e;
      setGone(true);
      return { accounts: [], max: 0 };
    }),
    [workspaceId, brandId, login],
  );
  const { state, reload } = useLoad(fetcher);
  // Only what the person changed: an account they left alone follows the list, also when it is read again.
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = state.kind === "ready" ? state.data.accounts : [];
  const max = state.kind === "ready" ? state.data.max : 0;
  const ticked = list.filter((a) => changed[a.id] ?? a.connection !== null);
  const leaving = list.flatMap((a) => (a.connection && !ticked.includes(a) ? [{ ...a, updatedAt: a.connection.updatedAt }] : []));
  const why = !ticked.length ? "Tick at least one account to save." : ticked.length > max ? `At most ${max} accounts can be connected.` : null;

  function cancel() {
    if (busy) return;
    // Best effort: an unfinished login is also forgotten by itself after 10 minutes.
    if (!gone) void settingsApi.cancelMetaLogin(workspaceId, brandId, login).catch(() => {});
    onClose();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || why) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await settingsApi.saveMetaLogin(workspaceId, brandId, {
        state: login,
        accountIds: ticked.map((a) => a.id),
        disconnect: leaving.map((a) => ({ id: a.id, updatedAt: a.updatedAt })),
      }));
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 410) setGone(true);
      else {
        // Someone changed a connection meanwhile: show the list as it is now, its connected accounts ticked again.
        if (status === 409) {
          setChanged((c) => Object.fromEntries(Object.entries(c).filter(([, on]) => on)));
          reload();
        }
        setError(status === 403 ? "You can't manage this brand's connections any more. Nothing was saved." : status >= 500 ? "Couldn't save your choice. Try again." : errorMessage(err, "Couldn't save your choice. Try again."));
      }
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : cancel())}>
      {/* A long list scrolls by itself, so Save and what it will disconnect stay in view. */}
      <DialogContent className="flex flex-col overflow-hidden" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Choose your ad accounts</DialogTitle>
          <DialogDescription>
            {gone ? "This Meta login can't be used any more." : "Tick the ones this brand uses. Only those are connected."}
          </DialogDescription>
        </DialogHeader>
        {gone ? (
          <>
            <Notice tone="warning">It expired or was already used. Connect again to choose your accounts. Connections shows what is connected now.</Notice>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={cancel}>Close</Button>
              <Button type="button" onClick={onConnectAgain}>Connect again</Button>
            </DialogFooter>
          </>
        ) : state.kind === "ready" ? (
          <form onSubmit={(e) => void save(e)} className="flex min-h-0 flex-col gap-4">
            <ul aria-label="Ad accounts" className="min-h-28 divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {list.map((a) => {
                const on = ticked.includes(a);
                return (
                  <li key={a.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                      <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={on} disabled={busy} onChange={() => setChanged((c) => ({ ...c, [a.id]: !on }))} />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm">{a.name || "Unnamed"}</span>
                        <span className="block break-words text-xs text-muted-foreground">{a.id} · {a.currency}</span>
                        {a.note ? <span className="block text-xs text-warning-ink">{a.note}</span> : null}
                      </span>
                      {a.connection ? <StatusBadge tone={on ? "good" : "warn"} className="shrink-0">{on ? "Connected" : "Will disconnect"}</StatusBadge> : null}
                    </label>
                  </li>
                );
              })}
            </ul>
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {ticked.length} of {list.length} ticked.{why ? ` ${why}` : ""}
            </p>
            {leaving.length ? (
              <Notice tone="warning" title={`${leaving.length} connected account${leaving.length === 1 ? "" : "s"} will be disconnected when you save`}>
                <ul tabIndex={0} aria-label="Accounts that will be disconnected" className="max-h-20 overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {leaving.map((a) => <li key={a.id} className="break-words">{a.name || "Unnamed"} ({a.id})</li>)}
                </ul>
              </Notice>
            ) : null}
            <p role="alert" className="text-sm text-destructive empty:hidden">{error}</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={cancel} disabled={busy}>Cancel</Button>
              <Button type="submit" disabled={busy || why !== null}>{busy ? "Saving…" : "Save"}</Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            {state.kind === "loading" ? <ListSkeleton label="Loading ad accounts" rowClass="h-12" />
              : state.kind === "error" ? <LoadError message={state.message} onRetry={reload} />
              : <p className="text-sm">You can&apos;t manage this brand&apos;s connections. Ask someone who can.</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={cancel}>Cancel</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
