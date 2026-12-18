"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { StatusBadge } from "@/components/ui/status-badge";
import { ApiError, errorMessage, settingsApi, type LoginAccount, type LoginSaved, type Provider } from "@/components/settings/api";
import { ListSkeleton, LoadError, selectClass, useLoad } from "@/components/settings/shared";

const TICK = "Tick the ones this brand uses. Only those are connected.";
/** The providers whose login can return several accounts, and their words. How many may be chosen comes from the server.
 * The same providers as CHOOSES in the server's services/login-choice.ts: one missing here gets no list and no message. */
const CHOICE = {
  META_ADS: { title: "Choose your ad accounts", hint: TICK, one: "Meta Ads account", list: "Ad accounts" },
  META: { title: "Choose your Facebook Pages", hint: TICK, one: "Facebook Page", list: "Facebook Pages" },
  YOUTUBE: { title: "Choose your YouTube channels", hint: TICK, one: "YouTube channel", list: "YouTube channels" },
  LINKEDIN: { title: "Choose your LinkedIn Pages", hint: TICK, one: "LinkedIn Page", list: "LinkedIn Pages" },
  GOOGLE_BUSINESS: { title: "Choose your business location", hint: "Pick the one this brand uses. Google reviews and posts go through one location.", one: "Google Business location", list: "Locations" },
} satisfies Partial<Record<Provider, object>>;
export type ChoiceProvider = keyof typeof CHOICE;
export const isChoiceProvider = (p: string | null): p is ChoiceProvider => p !== null && Object.hasOwn(CHOICE, p);

const NO_COMPANY = "No company shown by Meta";
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const named = (a: LoginAccount) => a.name || "Unnamed";
/** What tells two accounts with one name apart. A Google location's id says nothing to people: its address, if it has one. */
const second = (provider: ChoiceProvider, a: LoginAccount) => (provider === "GOOGLE_BUSINESS" ? a.detail ?? `No address on Google (location ${a.id.split("/").pop()})` : [a.id, a.detail].filter(Boolean).join(" · "));

/** What a saved choice did, for the Connections banner. */
export function savedText(provider: ChoiceProvider, { connected, kept, disconnected, cancelledPosts, analytics }: LoginSaved) {
  const { one } = CHOICE[provider];
  return [
    connected ? `Connected ${count(connected, one)}.` : null,
    kept ? `${count(kept, one)} kept the system user token.` : null,
    disconnected ? `Disconnected ${count(disconnected, one)}.` : null,
    analytics === false ? "Analytics couldn't be set to show the chosen account. Press Change ad account below to choose it." : null,
    cancelledPosts ? `${count(cancelledPosts, "scheduled post")} ${cancelledPosts === 1 ? "was" : "were"} cancelled; schedule ${cancelledPosts === 1 ? "it" : "them"} again from the calendar${provider === "LINKEDIN" ? `, or post ${cancelledPosts === 1 ? "it" : "them"} by hand` : ""}.` : null,
  ].filter(Boolean).join(" ");
}

/** By company, A to Z, the ones without a company last; one unnamed group when the login names no company at all. */
export function byCompany(list: LoginAccount[]): { company: string | null; accounts: LoginAccount[] }[] {
  if (!list.some((a) => a.group)) return [{ company: null, accounts: list }];
  const names = [...new Set(list.flatMap((a) => a.group ?? []))].sort((a, b) => a.localeCompare(b));
  const none = list.filter((a) => !a.group);
  return [
    ...names.map((company) => ({ company, accounts: list.filter((a) => a.group === company) })),
    ...(none.length ? [{ company: NO_COMPANY, accounts: none }] : []),
  ];
}

/**
 * The last step of a login that can return several accounts: choose the ones this brand uses. Opens with the connected
 * ones ticked; one left unticked is disconnected on Save, named before that. Nothing is saved until Save: closing it
 * any other way cancels the login on the server. A press outside does nothing, since the login would be lost with it.
 */
export function ChooseAccountsDialog({ workspaceId, brandId, provider, login, onClose, onSaved, onConnectAgain }: {
  workspaceId: string;
  brandId: string;
  provider: ChoiceProvider;
  /** The callback's `connectLogin`. */
  login: string;
  onClose: () => void;
  onSaved: (saved: LoginSaved) => void;
  onConnectAgain: () => void;
}) {
  const words = CHOICE[provider];
  const [gone, setGone] = useState(false);
  const fetcher = useCallback(
    () => settingsApi.login(workspaceId, brandId, login).catch((e: unknown) => {
      if (!(e instanceof ApiError && e.status === 410)) throw e;
      setGone(true);
      return { accounts: [], max: 0, others: [], analytics: undefined, keep: null };
    }),
    [workspaceId, brandId, login],
  );
  const { state, reload } = useLoad(fetcher);
  // Only what the person changed: an account they left alone follows the list, also when it is read again.
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  // The account Analytics shows: the one picked here, else the one it shows now, else the only one ticked. One this login
  // can't see stays the one shown (`keep`) until another is picked: nothing is sent then.
  const [marked, setMarked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = state.kind === "ready" ? state.data.accounts : [];
  const max = state.kind === "ready" ? state.data.max : 0;
  const others = state.kind === "ready" ? state.data.others : [];
  const single = max === 1;
  const ticked = list.filter((a) => changed[a.id] ?? a.selected);
  const leaving = list.flatMap((a) => (a.connection && !ticked.includes(a) ? [{ ...a, connection: a.connection }] : []));
  const posts = leaving.reduce((n, a) => n + a.connection.scheduled, 0);
  // undefined: not Meta Ads, or an older server that can't set it.
  const shownNow = state.kind === "ready" ? state.data.analytics : undefined;
  const keep = state.kind === "ready" ? state.data.keep : null;
  const analytics = shownNow === undefined ? undefined : keep ? ticked.find((a) => a.id === marked) : ticked.length === 1 ? ticked[0] : ticked.find((a) => a.id === marked) ?? ticked.find((a) => a.id === shownNow);
  const why = !ticked.length ? (single ? "Pick one to save." : "Tick at least one to save.") : ticked.length > max ? `At most ${max} can be connected.` : shownNow !== undefined && !analytics && !keep ? "Choose the account Analytics shows." : null;
  const set = (accounts: LoginAccount[], on: boolean) =>
    setChanged((c) => ({ ...(single ? Object.fromEntries(list.map((a) => [a.id, false])) : c), ...Object.fromEntries(accounts.map((a) => [a.id, on])) }));

  function cancel() {
    if (busy) return;
    // Best effort: an unfinished login is also forgotten by itself after 10 minutes.
    if (!gone) void settingsApi.cancelLogin(workspaceId, brandId, login).catch(() => {});
    onClose();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || why) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await settingsApi.saveLogin(workspaceId, brandId, {
        state: login,
        accountIds: ticked.map((a) => a.id),
        disconnect: leaving.map((a) => ({ id: a.id, updatedAt: a.connection.updatedAt })),
        ...(analytics && { analytics: analytics.id }),
      }));
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 410) setGone(true);
      else {
        // Someone changed a connection meanwhile: show the list as it is now, its connected accounts ticked again.
        if (status === 409) {
          setChanged((c) => (single ? {} : Object.fromEntries(Object.entries(c).filter(([, on]) => on))));
          reload();
        }
        setError(status === 403 ? "You can't manage this brand's connections any more. Nothing was saved." : status >= 500 ? "Couldn't save your choice. Try again." : errorMessage(err, "Couldn't save your choice. Try again."));
      }
      setBusy(false);
    }
  }

  const row = (a: LoginAccount) => {
    const on = ticked.includes(a);
    return (
      <li key={a.id}>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
          <input type={single ? "radio" : "checkbox"} name={single ? "account" : undefined} className="size-4 shrink-0 accent-primary" checked={on} disabled={busy} onChange={() => set([a], single || !on)} />
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm">{named(a)}</span>
            <span className="block break-words text-xs text-muted-foreground">{second(provider, a)}</span>
            {a.note ? <span className="block text-xs text-warning-ink">{a.note}</span> : null}
          </span>
          {a.connection ? <StatusBadge tone={on ? "good" : "warn"} className="shrink-0">{on ? "Connected" : "Will disconnect"}</StatusBadge> : null}
        </label>
      </li>
    );
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : cancel())}>
      {/* A long list scrolls by itself, so Save and what it will disconnect stay in view. */}
      <DialogContent className="flex flex-col overflow-hidden" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
          <DialogDescription>{gone ? "This login can't be used any more." : words.hint}</DialogDescription>
        </DialogHeader>
        {gone ? (
          <>
            <Notice tone="warning">It expired or was already used, or you switched to another business since. Connect again to choose your accounts. Connections shows what is connected now.</Notice>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={cancel}>Close</Button>
              <Button type="button" onClick={onConnectAgain}>Connect again</Button>
            </DialogFooter>
          </>
        ) : state.kind === "ready" ? (
          <form onSubmit={(e) => void save(e)} className="flex min-h-0 flex-col gap-4">
            <ul aria-label={words.list} className="min-h-28 divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {byCompany(list).map(({ company, accounts }) => company === null ? accounts.map(row) : (
                <li key={company}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 bg-muted/60 px-4 py-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      aria-label={`${company}: all accounts`}
                      className="size-4 shrink-0 accent-primary"
                      ref={(el) => { if (el) el.indeterminate = accounts.some((a) => ticked.includes(a)) && !accounts.every((a) => ticked.includes(a)); }}
                      checked={accounts.every((a) => ticked.includes(a))}
                      disabled={busy}
                      onChange={(e) => set(accounts, e.target.checked)}
                    />
                    <span className="min-w-0 break-words">{company}</span>
                  </label>
                  <ul aria-label={company} className="divide-y divide-border border-t border-border">{accounts.map(row)}</ul>
                </li>
              ))}
            </ul>
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {single ? why : `${ticked.length} of ${list.length} ticked.${why ? ` ${why}` : ""}`}
            </p>
            {shownNow !== undefined && ticked.length > (keep ? 0 : 1) ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="login-analytics" className="text-sm font-medium">Show in Analytics</label>
                <select id="login-analytics" className={selectClass} disabled={busy} value={analytics?.id ?? ""} onChange={(e) => setMarked(e.target.value)}>
                  {keep ? <option value="">Keep {keep.name || "Unnamed"} ({keep.id})</option> : analytics ? null : <option value="">Choose one of the ticked accounts</option>}
                  {ticked.map((a) => <option key={a.id} value={a.id}>{named(a)} ({second(provider, a)})</option>)}
                </select>
              </div>
            ) : analytics ? <p className="break-words text-sm">Analytics will show {named(analytics)}.</p> : null}
            {leaving.length ? (
              <Notice tone="warning" title={`${leaving.length} connected ${single ? "location" : "account"}${leaving.length === 1 ? "" : "s"} will be disconnected when you save`}>
                <ul tabIndex={0} aria-label="Accounts that will be disconnected" className="max-h-20 overflow-y-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {leaving.map((a) => <li key={a.id} className="break-words">{named(a)} ({second(provider, a)})</li>)}
                </ul>
                {posts ? <p className="mt-1">{count(posts, "scheduled post")} will be cancelled. {posts === 1 ? "It stays" : "They stay"} approved, ready to schedule again.</p> : null}
              </Notice>
            ) : null}
            {/* google/business.ts on the server reads the oldest working location, which may be one this login can't see. */}
            {single && others.length ? (
              <Notice tone="warning">{others.join(", ")} stays connected, because this login can&apos;t see it, and may be used instead of the one you pick. Disconnect it in Connections if this brand doesn&apos;t use it.</Notice>
            ) : null}
            <p role="alert" className="text-sm text-destructive empty:hidden">{error}</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={cancel} disabled={busy}>Cancel</Button>
              <Button type="submit" disabled={busy || why !== null}>{busy ? "Saving…" : "Save"}</Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            {state.kind === "loading" ? <ListSkeleton label="Loading accounts" rowClass="h-12" />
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
