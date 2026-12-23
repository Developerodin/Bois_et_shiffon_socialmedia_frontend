"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Link2, Plug } from "lucide-react";
import { FixProblem } from "@/components/data/fix-problem";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import {
  errorMessage,
  settingsApi,
  type Connection,
  type Provider,
  type ProviderInfo,
} from "@/components/settings/api";
import { CONNECT_RETURN_KEY, connectReturnPath } from "@/lib/connect-return";
import { ChooseAccountsDialog, isChoiceProvider, savedText } from "@/components/settings/choose-accounts-dialog";
import { changeLabel, isPickProvider, PickSourceDialog, type PickProvider } from "@/components/settings/pick-source-dialog";
import { rememberFocus } from "@/components/settings/return-focus";
import { connectionBadge } from "@/lib/status";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  ConfirmDialog,
  LoadedSection,
  formatDate,
  useLoad,
} from "@/components/settings/shared";
import { BARS, SECTIONS } from "@/components/settings/settings-skeletons";
import { SettingsTab } from "@/components/settings/settings-frame";
import { useBrandTimes } from "@/components/shell/brand-zone";
import { brandBase } from "@/lib/tasks-api";
import { knownProblem } from "@/lib/known-problem";
import { pollDelay } from "@/lib/sync-poll";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { NOT_YET } from "@/lib/social-channels";
import { formatter } from "@/lib/zoned-time";

const PURPOSE: Record<Provider, string> = {
  META: "Publish to your Facebook Pages and read Page insights.",
  INSTAGRAM: "Publish to your Instagram professional account and read its insights.",
  THREADS: "Publish to Threads and read post insights.",
  GOOGLE: "Read website traffic (Analytics) and search queries (Search Console).",
  GOOGLE_BUSINESS: "Read and reply to Google reviews, and post updates to your Google Business Profile.",
  REDDIT: "Find relevant conversations and post approved replies.",
  PINTEREST: "Publish approved Pins to your boards and read saves and clicks.",
  SHOPIFY: "Sync your products, prices and stock from your Shopify store.",
  LINKEDIN: "Publish approved posts to your LinkedIn company Pages. LinkedIn asks you to sign in again about every 60 days.",
  X: "Publish approved posts to your X account. One account per business.",
  YOUTUBE: "Upload approved Shorts and videos to your YouTube channel. Asks only to upload and to see your channel.",
  META_ADS: "Read ad spend, purchases and ROAS from your Meta ad accounts. Its own login, asking for ad reading only.",
  // Disconnecting doesn't revoke at Google: the grant is shared with the login's other Google connections.
  GOOGLE_ADS: "Read ad spend, purchases and ROAS from your Google Ads accounts. We only read; nothing is changed. To remove our access entirely, also remove it at myaccount.google.com.",
};
/**
 * The agents whose pages use a provider's accounts, named only while those pages show (the flags): Wave publishes and
 * shows each channel's numbers; Surge's Growth reports has Website, Search, Facebook, Instagram and Threads (viewsFor),
 * with the `data` flag; Pace's Performance report has Google Ads and Meta Ads (adsViewsFor) and reads the store's
 * products in them, with the `ads` flag. None for Reddit and Google reviews, which no agent's page shows yet.
 */
function usedBy(provider: Provider, { showAds, showSearch }: { showAds: boolean; showSearch: boolean }): string | null {
  switch (provider) {
    case "META":
    case "INSTAGRAM":
    case "THREADS":
      return showSearch ? "Wave and Surge" : "Wave";
    case "PINTEREST":
    case "LINKEDIN":
    case "X":
    case "YOUTUBE":
      return "Wave";
    case "SHOPIFY":
      return showAds ? "Wave and Pace" : "Wave";
    case "GOOGLE":
      return showSearch ? "Surge" : null;
    case "META_ADS":
    case "GOOGLE_ADS":
      return showAds ? "Pace" : null;
    default:
      return null;
  }
}
/**
 * The list's groups, in the order shown (A26). Not lib/social-channels' SOCIAL_PROVIDERS: that one answers "which
 * connections does a channel row publish through" (no Reddit); this one only says where a provider sits on this page.
 */
const GROUPS = ["Social", "Commerce", "Insights & ads", "Search", "Other"] as const;
type Group = (typeof GROUPS)[number];
/** The line under a group's title. */
const GROUP_LINE: Record<Group, string> = {
  Social: "Where approved posts go out, and where their results come from.",
  Commerce: "Your store's products, prices and stock.",
  "Insights & ads": "What your ads cost and what they bring in.",
  Search: "Your website's visitors, and how people find you on Google.",
  Other: "Other accounts this business can connect.",
};
const GROUP: Record<Provider, Group> = {
  INSTAGRAM: "Social",
  META: "Social",
  THREADS: "Social",
  PINTEREST: "Social",
  LINKEDIN: "Social",
  X: "Social",
  YOUTUBE: "Social",
  REDDIT: "Social",
  SHOPIFY: "Commerce",
  META_ADS: "Insights & ads",
  GOOGLE_ADS: "Insights & ads",
  GOOGLE: "Search",
  GOOGLE_BUSINESS: "Search",
};
/** A provider this build doesn't know yet (a newer server) goes under Other. */
export const groupOf = (provider: string): Group => (GROUP as Record<string, Group | undefined>)[provider] ?? "Other";

/** LinkedIn or X while the server can't connect it: never hidden, its row says so (owner, 2026-12-18). It opens by itself. */
const notYet = (p: { provider: string; configured: boolean }) => p.provider in NOT_YET && !p.configured;
/** LinkedIn with a Page already there: nobody is told to post by hand what goes out by itself. (X's: X_STOPPED.) */
const LINKEDIN_PAGES_STAY = "Connecting isn't available right now. Connected Pages keep working; one that needs reconnecting has to wait until connecting is available.";
/** X stopped for this workspace by a platform admin: its account can only be disconnected. */
const X_STOPPED = "X is stopped for this workspace: nothing is posted to it. You can still disconnect the account.";

/**
 * A group's providers in the order shown: those with accounts, then those set up on the server but not connected.
 * A provider that isn't set up and has no account is only named, in the group's folded line (`notSetUp`); one that
 * still has accounts keeps its row, so the accounts stay in view. LinkedIn and X always have their row (notYet).
 */
export function groupProviders<P extends { provider: string; configured: boolean }>(providers: P[], hasAccounts: (p: P) => boolean) {
  return GROUPS.flatMap((group) => {
    const mine = providers.filter((p) => groupOf(p.provider) === group);
    const connected = mine.filter(hasAccounts);
    const rest = mine.filter((p) => !hasAccounts(p));
    return mine.length ? [{ group, rows: [...connected, ...rest.filter((p) => p.configured || notYet(p))], notSetUp: rest.filter((p) => !p.configured && !notYet(p)) }] : [];
  });
}

/** How the last product sync went, in words; the time follows ("Products synced 2 h ago"). */
const SYNC_LINE: Record<NonNullable<Connection["lastSyncState"]>, string> = {
  ok: "Products synced",
  incomplete: "Product sync incomplete",
  failed: "Last product sync failed",
};

/** Where focus goes with no button to return to: the first group's heading. The list's own title is for screen readers only. */
const FIRST_GROUP = "connections-group-0";
/** An account as its buttons and the disconnect question name it. */
const accountName = (c: Connection) => `${c.displayName}${c.accountId ? ` (${c.accountId})` : ""}`;

/** Ad providers: listed only with the `ads` flag; Google Ads also only while the server has it switched on. */
const shownProvider = (p: ProviderInfo, showAds: boolean) =>
  p.provider === "GOOGLE_ADS" ? showAds && p.configured : showAds || p.provider !== "META_ADS";

type Props = {
  workspaceId: string;
  brandId: string;
  canManage: boolean;
  /** Result of the OAuth round-trip, read from the URL by the parent. */
  notice: { kind: "ok" | "error"; text: string; names?: string[] } | null;
  /** The `ads` flag: only then is the Meta Ads card listed. */
  showAds?: boolean;
  /** The `data` flag: only then does Analytics have the Website and Search views, whose sites are chosen here. */
  showSearch?: boolean;
};

export function ConnectionsTab({ workspaceId, brandId, canManage, notice, showAds = false, showSearch = false }: Props) {
  // The reads under way, so the sync poll never starts one on top of a slow one (a new read drops the one before it).
  // A count, not a flag: a reload on top of a poll leaves two out, and the first to answer mustn't clear the other.
  const reading = useRef(0);
  const fetcher = useCallback(() => {
    reading.current += 1;
    return settingsApi.connections(workspaceId, brandId).then((d) => (d.stopped ? { ...d, connections: [...d.connections, ...d.stopped] } : d)).finally(() => {
      reading.current -= 1;
    });
  }, [workspaceId, brandId]);
  const { zones } = useBrandTimes(brandBase(workspaceId, brandId));
  // Cached per business inside Settings (a tab switch shows the last list, then refreshes quietly). The /connections
  // page has no cache provider, so it always reads afresh.
  const { state, reload, poll } = useLoad(fetcher, { cacheKey: `connections:${workspaceId}:${brandId}` });
  // "Product sync running" changes by itself when the sync ends: the quiet refresh, repeated only while a sync runs and
  // the browser tab is in view; the answer without `syncRunning` ends it. The Products page's rule (pollDelay): every
  // 4 s, every 30 s after 3 minutes, and no more after an hour (a job that never ends, a store that stays down); the
  // line then updates when the tab is shown again. A failed read keeps the list (poll) and the next one comes by the
  // same rule: the steps follow the clock, not the answers.
  const syncRunning = state.kind === "ready" && state.data.connections.some((c) => c.syncRunning);
  useEffect(() => {
    if (!syncRunning) return;
    const started = Date.now();
    let timer: number | undefined;
    const next = () => {
      const delay = pollDelay(started, Date.now());
      if (delay === null) return;
      timer = window.setTimeout(() => {
        if (!document.hidden && reading.current === 0) poll();
        next();
      }, delay);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [syncRunning, poll]);
  const router = useRouter();
  const [busy, setBusy] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Connection | null>(null);
  // Dialogs opened from code have no trigger for Radix to give the focus back to: remember the opener, for a Change button
  const changeFocus = useRef<ReturnType<typeof rememberFocus> | null>(null);
  const shopifyFocus = useRef<ReturnType<typeof rememberFocus> | null>(null); // and for the Shopify dialog
  const [shopifyOpen, setShopifyOpen] = useState(false);
  const [systemOpen, setSystemOpen] = useState(false);
  // A login whose accounts are still to be chosen, and its provider. It stays in the URL until the list is closed, so a
  // refresh opens it again; `arrived` holds it back while the page may still go back to /connections (below).
  const query = useSearchParams();
  const login = query.get("connectLogin");
  const loginProvider = query.get("provider");
  // Choosing the website or ad account Analytics shows: after a login, from Analytics' link (?pick=) or the Change
  // button. From the URL once; a refresh doesn't ask again.
  const [picking, setPicking] = useState<PickProvider | null>(null);
  const picks = (p: string): p is PickProvider => isPickProvider(p) && (p === "GOOGLE" ? showSearch : showAds);
  const [arrived, setArrived] = useState(false);
  const [shown, setShown] = useState(notice);
  // Hide a disconnected account at once; the list refetch from the database can take seconds.
  const [gone, setGone] = useState<Set<string>>(new Set());
  const fresh = new Set(shown?.kind === "ok" ? shown.names : []);

  // A "Connected X" banner is only true if the list agrees: wait for the list, and say so when an account isn't there.
  let banner: { kind: "ok" | "error"; text: string } | null = error ? { kind: "error", text: error } : shown;
  if (!error && shown?.kind === "ok" && shown.names) {
    if (state.kind === "loading") banner = null;
    else if (state.kind === "ready") {
      // Ad logins come back under their provider's label: no account names in the URL.
      const label = (c: Connection) => state.data.providers.find((p) => p.provider === c.provider)?.label;
      const missing = shown.names.filter((n) => !state.data.connections.some((c) => (c.displayName === n || label(c) === n) && c.status === "ACTIVE"));
      if (missing.length)
        banner = { kind: "error", text: `${missing.join(", ")} did not show up as connected. Press Connect to try again.` };
    }
  }

  // The OAuth result arrives as one-time URL params; drop them so a refresh or a shared link
  // doesn't replay the message.
  // Once per notice: React's dev double effect would otherwise run it again after the remembered page was removed, and
  // its replaceState put the URL back on Settings under the router.replace to /connections.
  const handledNotice = useRef<typeof notice | string>(null);
  useEffect(() => {
    const result = notice ?? login ?? query.get("pick");
    if (!result || handledNotice.current === result) return;
    handledNotice.current = result;
    const url = new URL(window.location.href);
    // The callback lands on Settings. If Connect started on the Connections page, go back there with the same result.
    // The remembered value is removed after one read, so a refresh does not bounce again.
    if (url.pathname === "/settings") {
      let back: "/connections" | null = null;
      try {
        back = connectReturnPath(window.sessionStorage.getItem(CONNECT_RETURN_KEY));
        window.sessionStorage.removeItem(CONNECT_RETURN_KEY);
      } catch {
        /* storage blocked: stay on Settings */
      }
      if (back) {
        url.searchParams.delete("tab");
        router.replace(`${back}${url.search}`);
        return;
      }
    }
    setArrived(true);
    const pick = url.searchParams.get("pick");
    if (isPickProvider(pick)) setPicking(pick);
    url.searchParams.delete("pick");
    url.searchParams.delete("connected");
    url.searchParams.delete("connectError");
    url.searchParams.delete("connectProblem");
    window.history.replaceState(null, "", url); // null: Next then keeps its own copy of the URL in step
  }, [notice, login, query, router]);

  // From a notice in the bell (?problem=<provider>): to that provider's row, once, when the list is there.
  const ready = state.kind === "ready";
  const problem = query.get("problem");
  useEffect(() => {
    if (!ready || !problem) return;
    // After the bell has closed and given the focus back to its button (clicked while already on this page).
    const t = setTimeout(() => {
      const row = document.getElementById(`connection-${problem}`);
      row?.scrollIntoView({ block: "center" });
      row?.focus({ preventScroll: true });
      const url = new URL(window.location.href);
      url.searchParams.delete("problem");
      window.history.replaceState(null, "", url);
      poll(); // the list may be older than the notice
    }, 50);
    return () => clearTimeout(t);
  }, [ready, problem, poll]);

  /** For a dialog nothing on the page opened. After Radix's own return of focus, which finds no opener. */
  const focusHeading = () =>
    setTimeout(() => {
      const group = document.getElementById(FIRST_GROUP);
      if (group) return group.focus();
      // Closed before the list arrived: the list's title, so the place on the page isn't lost.
      const title = document.getElementById("connections-h");
      title?.setAttribute("tabindex", "-1");
      title?.focus();
    }, 50);

  /** The list of a login's accounts closes: its login leaves the URL. Focus goes to the heading (nothing opened it). */
  function closeLogin() {
    const url = new URL(window.location.href);
    url.searchParams.delete("connectLogin");
    url.searchParams.delete("provider");
    window.history.replaceState(null, "", url);
    focusHeading();
  }

  // Only once the list shows the new login: the pickers read from it. After a login the new one comes first (the latest
  // changed: the banner names only the provider).
  const logins = picking && state.kind === "ready" ? state.data.connections.filter((c) => c.provider === picking && c.status === "ACTIVE").sort((a, b) => fresh.size ? (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") : 0) : [];
  function closePicker() {
    setPicking(null);
    if (!changeFocus.current) return void focusHeading();
    changeFocus.current();
    changeFocus.current = null;
  }

  async function connect({ provider, kind }: Pick<ProviderInfo, "provider" | "kind">) {
    if (kind === "token") {
      shopifyFocus.current = rememberFocus(FIRST_GROUP);
      return setShopifyOpen(true);
    }
    setBusy(provider);
    setError(null);
    try {
      try {
        window.sessionStorage.setItem(CONNECT_RETURN_KEY, window.location.pathname);
      } catch {
        /* storage blocked: the callback lands on Settings as before */
      }
      const { url } = await settingsApi.startConnect(workspaceId, brandId, provider);
      window.location.assign(url); // full-page redirect to the provider's consent screen
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  const list = (data: { providers: ProviderInfo[]; connections: Connection[] }) => {
    const accountsOf = (p: ProviderInfo) => data.connections.filter((c) => c.provider === p.provider && !gone.has(c.id));
    const groups = groupProviders(data.providers.filter((p) => shownProvider(p, showAds)), (p) => accountsOf(p).length > 0);
    const providerRow = (p: ProviderInfo) => {
        const accounts = accountsOf(p);
        const agents = usedBy(p.provider, { showAds, showSearch });
        return (
          <li key={p.provider} id={`connection-${p.provider}`} tabIndex={-1} className="flex scroll-mt-24 flex-col gap-3 py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {/* ListRow's look, not ListRow: that is one line, and this row holds the provider's accounts under it.
                The actions drop under the description where they don't fit beside it. */}
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="flex min-w-0 flex-1 basis-80 gap-3">
                <Link2 aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-card-title">{p.label}</p>
                  <p className="mt-1 text-body text-muted-foreground">
                    {notYet(p) ? (accounts.length ? (p.provider === "X" ? X_STOPPED : LINKEDIN_PAGES_STAY) : NOT_YET[p.provider]) : PURPOSE[p.provider]}
                    {agents && !notYet(p) ? ` Used by ${agents}.` : ""}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
              {/* With accounts, each account's own badge below says how it is. */}
              {!p.configured ? (
                <StatusBadge tone="muted">{p.provider === "X" && accounts.length ? "Stopped" : notYet(p) ? "Not available yet" : "Not set up"}</StatusBadge>
              ) : !accounts.length ? (
                <StatusBadge tone="muted">Not connected</StatusBadge>
              ) : null}
              {p.configured && canManage ? (
                <>
                  {p.provider === "META_ADS" ? (
                    <Button size="md" variant="outline" onClick={() => setSystemOpen(true)} disabled={busy !== null}>
                      Use a system user token
                    </Button>
                  ) : null}
                  {picks(p.provider) && accounts.some((c) => c.status === "ACTIVE") ? (
                    <Button size="md" variant="outline" disabled={busy !== null} onClick={() => {
                      changeFocus.current = rememberFocus(FIRST_GROUP);
                      setPicking(p.provider as PickProvider);
                    }}>
                      {changeLabel(p.provider)}
                    </Button>
                  ) : null}
                  <Button
                    size="md"
                    variant="outline"
                    onClick={() => connect(p)}
                    disabled={busy !== null}
                    // Starts with the words on the button, then which provider: every row has one.
                    aria-label={busy === p.provider ? `Opening… ${p.label}` : `${accounts.length ? "Reconnect" : "Connect"} ${p.label}`}
                  >
                    {busy === p.provider ? "Opening…" : accounts.length ? "Reconnect" : "Connect"}
                  </Button>
                </>
              ) : null}
              </div>
            </div>
            {accounts.map((c) => (
              <div
                key={c.id}
                className={
                  fresh.has(c.displayName) && c.status === "ACTIVE"
                    ? "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/50 bg-success/10 px-4 py-2.5"
                    : "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-transparent bg-muted/40 px-4 py-2.5"
                }
              >
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <StatusBadge tone={connectionBadge(c.status).tone}>{connectionBadge(c.status).label}</StatusBadge>
                  <span className="truncate text-sm">{c.displayName}</span>
                  {c.accountId ? <span className="text-xs text-muted-foreground">{c.accountId}</span> : null}
                  {c.inAnalytics ? <span className="text-xs text-muted-foreground">Shown in Analytics</span> : null}
                  {c.premium === undefined ? null : <span className="text-xs text-muted-foreground">{c.premium ? "X Premium" : "No X Premium"}</span>}
                  {c.via === "mcp" ? <span className="text-xs text-muted-foreground">Shopify MCP · products only</span> : null}
                  <span className="text-xs text-muted-foreground">
                    {fresh.has(c.displayName) && c.status === "ACTIVE" ? "just now" : `since ${formatDate(c.connectedAt, zones)}`}
                  </span>
                  {/* updatedAt also moves on status changes and token refreshes: the last time anything changed here (A25). */}
                  {/* An older server doesn't send it: no line rather than "Last updated —". */}
                  {c.updatedAt ? <span className="text-xs text-muted-foreground">Last updated {formatDate(c.updatedAt, zones)}</span> : null}
                  {/* A state this build doesn't know (or none, from an older server): no line rather than a wrong one. */}
                  {c.syncRunning ? (
                    <span className="text-xs text-muted-foreground">Product sync running</span>
                  ) : c.lastSyncAt && c.lastSyncState && SYNC_LINE[c.lastSyncState] ? (
                    <span className="text-xs text-muted-foreground">
                      {SYNC_LINE[c.lastSyncState]} {timeAgo(c.lastSyncAt)}
                    </span>
                  ) : null}
                </div>
                {c.premium === false && c.status === "ACTIVE" && p.configured ? <p className="basis-full text-xs text-muted-foreground">Posts over 280 characters need X Premium. Just upgraded? Reconnect X here.</p> : null}
                {/* Also on a working account, when its access ends soon. */}
                {c.problem && p.configured && knownProblem(c.problem.cause) ? (
                  <FixProblem
                    cause={c.problem.cause}
                    provider={p.label}
                    date={c.problem.until && formatter(undefined, { timeZone: zones.brand, day: "numeric", month: "long" }).format(new Date(c.problem.until))}
                    canManage={canManage}
                    account={accountName(c)}
                    connecting={busy !== null}
                    onReconnect={() => void connect(p)}
                    onGone={focusHeading}
                    className="basis-full text-xs text-muted-foreground"
                  >
                    {c.status !== "ACTIVE" && (groupOf(c.provider) === "Social" || c.provider === "GOOGLE_BUSINESS") ? " Posts to it fail until it's reconnected." : null}
                  </FixProblem>
                ) : c.status !== "ACTIVE" && (
                  <p className="basis-full text-xs text-muted-foreground">
                    {/* The stored words may say to press Reconnect, which isn't there. */}
                    {(notYet(p) ? null : c.lastError) ?? "This account's access stopped working."}
                    {c.provider === "SHOPIFY" || c.provider === "META_ADS" || c.provider === "GOOGLE_ADS" || notYet(p) ? "" : " Posts to it fail until you press Reconnect."}
                  </p>
                )}
                {canManage && (
                  <div className="flex gap-2">
                    {c.status === "ERROR" && p.configured && (
                      <Button size="sm" onClick={() => connect(p)} disabled={busy !== null} aria-label={`${busy === c.provider ? "Opening…" : "Reconnect"} ${accountName(c)}`}>
                        {busy === c.provider ? "Opening…" : "Reconnect"}
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" aria-label={`Disconnect ${accountName(c)}`} onClick={() => setRemoving(c)}>
                      Disconnect
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </li>
        );
    };
    return (
      <div className="flex flex-col gap-6">
        {groups.map(({ group, rows, notSetUp }, i) => (
          <section key={group} aria-labelledby={`connections-group-${i}`} data-card className="rounded-card border border-card-line bg-card p-5 sm:p-6 lg:p-8">
            {/* tabIndex: the first one takes the focus when there is no button to give it back to. */}
            <h3 id={`connections-group-${i}`} tabIndex={-1} className="w-fit rounded font-display text-feature focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{group}</h3>
            <p className="mt-1 text-body text-muted-foreground">{GROUP_LINE[group]}</p>
            {rows.length ? <ul className="-mb-5 mt-1 divide-y divide-border">{rows.map(providerRow)}</ul> : null}
            {notSetUp.length ? (
              <p className={cn("text-meta text-muted-foreground", rows.length ? "mt-5 border-t border-border pt-5" : "mt-3")}>Not set up on this server: {notSetUp.map((p) => p.label).join(", ")}</p>
            ) : null}
          </section>
        ))}
        {/* Once, for the folded providers and for a "Not set up" row that still has accounts. */}
        {groups.some((g) => g.notSetUp.length || g.rows.some((p) => !p.configured && !notYet(p))) ? (
          <p className="px-1 text-meta text-muted-foreground">
            Providers that aren&apos;t set up need app keys on the server. Ask your platform admin.
          </p>
        ) : null}
      </div>
    );
  };

  const result = (b: NonNullable<typeof banner>) => (
    <Notice
      tone={b.kind}
      announce={b.kind === "error"}
      onDismiss={() => {
        setShown(null);
        setError(null);
      }}
    >
      {b.text}
      {b.kind === "ok" && shown?.names && " Agents can now use this account for this brand."}
    </Notice>
  );

  return (
    <SettingsTab>
      {/* The status region is mounted before the result comes, so it is read out; out of the layout while there is none. */}
      <div role="status" className={banner?.kind === "ok" ? undefined : "sr-only"}>{banner?.kind === "ok" ? result(banner) : null}</div>
      {banner?.kind === "error" ? result(banner) : null}
      {/* From Analytics' link, before anything is connected. */}
      {!banner && picking && canManage && picks(picking) && state.kind === "ready" && !logins.length ? (
        <Notice onDismiss={() => setPicking(null)}>
          {state.data.connections.some((c) => c.provider === picking && !gone.has(c.id)) ? "Reconnect" : "Connect"} {state.data.providers.find((p) => p.provider === picking)?.label ?? "the login"} first. Then you choose what Analytics shows.
        </Notice>
      ) : null}
      <LoadedSection
        {...SECTIONS.connections}
        // Read-only (A7): rows without actions, and who to ask.
        intro={canManage ? undefined : "Ask someone who manages connections to connect or disconnect accounts."}
        state={state}
        onRetry={reload}
        skeleton={<BARS.connections edit={canManage} />}
        forbidden={<EmptyState icon={Plug} title="You can't see this brand's connections" description="Your role doesn't include access to this brand." />}
      >
        {list}
      </LoadedSection>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        // Both pages that show this list have the first group's heading (/connections has no Settings panel).
        returnFocus={{ fallbackId: FIRST_GROUP, removed: FIRST_GROUP }}
        title={`Disconnect ${removing ? accountName(removing) : ""}?`}
        description={
          removing?.provider === "SHOPIFY"
            ? "Products stop syncing from this store; the next sync reads your website's product feed instead. You can reconnect any time."
            : "Agents will stop publishing to and reading from this account, and posts scheduled to it are cancelled (they stay approved, ready to schedule again). You can reconnect any time."
        }
        confirmLabel="Disconnect"
        onConfirm={async () => {
          const c = removing!;
          const { cancelled } = await settingsApi.disconnect(workspaceId, brandId, c.id);
          setGone((g) => new Set(g).add(c.id));
          setError(null);
          setShown({
            kind: "ok",
            text: `Disconnected ${c.displayName}. Agents will no longer use it.${cancelled ? ` ${cancelled} scheduled post${cancelled === 1 ? " was" : "s were"} cancelled; schedule ${cancelled === 1 ? "it" : "them"} again from the calendar${c.provider in NOT_YET ? `, or post ${cancelled === 1 ? "it" : "them"} by hand` : ""}.` : ""}`,
          });
          reload();
        }}
      />
      {login && isChoiceProvider(loginProvider) && arrived && canManage ? (
        <ChooseAccountsDialog
          key={login}
          workspaceId={workspaceId}
          brandId={brandId}
          provider={loginProvider}
          login={login}
          onClose={() => {
            closeLogin();
            reload(); // a save whose answer was lost, or a login used in another tab
          }}
          onSaved={(saved) => {
            closeLogin();
            setError(null);
            setShown({ kind: saved.analytics === false ? "error" : "ok", text: savedText(loginProvider, saved) });
            reload();
          }}
          onConnectAgain={() => {
            closeLogin();
            void connect({ provider: loginProvider, kind: "oauth" });
          }}
        />
      ) : null}
      {picking && canManage && picks(picking) && logins.length ? (
        <PickSourceDialog
          workspaceId={workspaceId}
          brandId={brandId}
          provider={picking}
          logins={logins}
          onClose={closePicker}
          onReconnect={() => {
            closePicker();
            void connect({ provider: picking, kind: "oauth" });
          }}
          onSaved={(text) => {
            closePicker();
            setError(null);
            setShown({ kind: "ok", text });
            reload(); // which account is shown in Analytics
          }}
        />
      ) : null}
      {systemOpen ? (
        <SystemTokenDialog
          workspaceId={workspaceId}
          brandId={brandId}
          onClose={() => setSystemOpen(false)}
          onConnected={(names) => {
            setSystemOpen(false);
            // Nothing in Analytics yet: ask which of them it shows.
            if (state.kind === "ready" && !state.data.connections.some((c) => c.inAnalytics)) setPicking("META_ADS");
            setError(null);
            setShown({ kind: "ok", text: `Connected ${names.join(", ")} with the system user token. It doesn't expire.`, names });
            reload();
          }}
        />
      ) : null}
      {shopifyOpen ? (
        <ShopifyDialog
          workspaceId={workspaceId}
          brandId={brandId}
          askCart={state.kind === "ready" ? (state.data.providers.find((p) => p.provider === "SHOPIFY")?.askCart ?? null) : null}
          mcp={state.kind === "ready" ? (state.data.providers.find((p) => p.provider === "SHOPIFY")?.mcp ?? false) : false}
          onClose={() => {
            setShopifyOpen(false);
            shopifyFocus.current?.();
          }}
          onConnected={(name, warning) => {
            setShopifyOpen(false);
            shopifyFocus.current?.();
            setError(null);
            setShown({ kind: "ok", text: `Connected ${name}. Its products sync in a minute.${warning ? ` ${warning}` : ""}`, names: [name] });
            reload();
          }}
        />
      ) : null}
    </SettingsTab>
  );
}

/**
 * Meta Ads on a System User token pasted from Business Manager (docs/meta-system-user.md on the server). The server
 * checks it is our app's, a system user's, never expiring and allowed to read ads, then connects every ad account it
 * sees; it replaces a personal login in place. Refusals are the server's fixed messages; the token is never shown back.
 */
function SystemTokenDialog({ workspaceId, brandId, onClose, onConnected }: { workspaceId: string; brandId: string; onClose: () => void; onConnected: (names: string[]) => void }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { connections } = await settingsApi.connectMetaSystemToken(workspaceId, brandId, token);
      setToken("");
      onConnected(connections.map((c) => c.displayName));
    } catch (err) {
      setError(errorMessage(err, "Couldn't use this token. Try again."));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Use a system user token</DialogTitle>
          <DialogDescription>
            A token that doesn&apos;t expire, so the ad numbers keep coming without signing in again every 60 days. In Business
            Manager, create a system user, assign it only your own ad account and our app, and generate a token with ads_read,
            expiry &ldquo;Never&rdquo;.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">System user token</span>
            <Input required type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} maxLength={600} />
          </label>
          <p aria-live="polite" className="text-sm text-destructive empty:hidden">
            {error}
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !token.trim()}>
              {busy ? "Checking…" : "Use this token"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Connect Shopify. Two ways: (1) our app, AskCart, when the platform is linked to it (`askCart`): per-brand asks for the
 * store's address and goes to AskCart's connect page (it comes back to Connections); single-store (interim) connects
 * with one press. (2) Shopify MCP, when the platform has a public agent profile (`mcp`): the store's address only, no
 * install; products only (orders need AskCart). Below them, a custom app's Admin API token.
 */
function ShopifyDialog({
  workspaceId,
  brandId,
  askCart,
  mcp,
  onClose,
  onConnected,
}: {
  workspaceId: string;
  brandId: string;
  askCart: "per-brand" | "single-store" | null;
  mcp: boolean;
  onClose: () => void;
  onConnected: (name: string, warning?: string) => void;
}) {
  const [shop, setShop] = useState("");
  const [askCartShop, setAskCartShop] = useState("");
  const [mcpShop, setMcpShop] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err, fallback));
      setBusy(false);
    }
  }

  function submitToken(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      const { connection } = await settingsApi.connectShopify(workspaceId, brandId, { shop, accessToken });
      onConnected(connection.displayName);
    }, "Couldn't connect Shopify.");
  }

  function connectAskCart(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      const res = await settingsApi.connectAskCart(workspaceId, brandId, askCart === "per-brand" ? askCartShop : undefined);
      if (res.url) {
        try {
          window.sessionStorage.setItem(CONNECT_RETURN_KEY, window.location.pathname);
        } catch {
          /* storage blocked: the callback lands on Settings */
        }
        window.location.assign(res.url); // AskCart's connect page; it sends the browser back to Connections
      } else if (res.connection) onConnected(res.connection.displayName);
    }, "Couldn't connect through AskCart.");
  }

  function connectMcp(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      const { connection, warning } = await settingsApi.connectShopifyMcp(workspaceId, brandId, mcpShop);
      onConnected(connection.displayName, warning);
    }, "Couldn't connect through Shopify MCP.");
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect Shopify</DialogTitle>
          <DialogDescription>Choose how this brand reads its Shopify store.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {askCart ? (
            <form onSubmit={connectAskCart} className="flex flex-col gap-3 rounded-xl border border-border p-4 text-sm">
              <div>
                <p className="font-medium">Connect with our app (AskCart)</p>
                <p className="text-muted-foreground">
                  {askCart === "per-brand"
                    ? "You approve AskCart in your Shopify admin, then come back here. No token to copy."
                    : "Connects the store AskCart reads. No token to copy."}
                </p>
              </div>
              {askCart === "per-brand" ? (
                <Input
                  required
                  autoComplete="off"
                  value={askCartShop}
                  onChange={(e) => setAskCartShop(e.target.value)}
                  placeholder="your-store.myshopify.com"
                  maxLength={200}
                  aria-label="Store address for AskCart"
                />
              ) : null}
              <Button type="submit" disabled={busy} className="self-start">
                {busy ? "Connecting…" : "Connect with AskCart"}
              </Button>
            </form>
          ) : null}
          {mcp ? (
            <form onSubmit={connectMcp} className="flex flex-col gap-3 rounded-xl border border-border p-4 text-sm">
              <div>
                <p className="font-medium">Connect with Shopify MCP</p>
                <p id="shopify-mcp-hint" className="text-muted-foreground">
                  Reads your products, prices and stock from your store&apos;s public catalogue. Nothing to install. Orders need our app
                  (AskCart). Enter the store&apos;s .myshopify.com address or its own domain.
                </p>
              </div>
              <Input
                required
                autoComplete="off"
                value={mcpShop}
                onChange={(e) => setMcpShop(e.target.value)}
                placeholder="your-store.myshopify.com"
                maxLength={200}
                aria-label="Store address for Shopify MCP"
                aria-describedby="shopify-mcp-hint"
              />
              <Button type="submit" variant="outline" disabled={busy} className="self-start">
                {busy ? "Checking…" : "Connect with Shopify MCP"}
              </Button>
            </form>
          ) : (
            // Unavailable as on a provider row of this page: readable text and a muted badge, no disabled button.
            <div className="flex flex-col items-start gap-3 rounded-xl border border-border p-4 text-sm sm:flex-row sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="font-medium">Shopify MCP</p>
                <p className="text-muted-foreground">Not set up on this platform. Ask your platform admin.</p>
              </div>
              <StatusBadge tone="muted" className="shrink-0">
                Not set up
              </StatusBadge>
            </div>
          )}
        </div>
        <form onSubmit={submitToken} className="flex flex-col gap-5">
          <p className="text-sm text-muted-foreground">
            Or use a custom app: in Shopify, go to Settings → Apps → Develop apps, create a custom app with the read_products
            and read_inventory Admin API scopes, install it, and paste its Admin API access token here.
          </p>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Store address</span>
            <Input required autoComplete="off" value={shop} onChange={(e) => setShop(e.target.value)} placeholder="your-store.myshopify.com" maxLength={200} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Admin API access token</span>
            <Input required type="password" autoComplete="off" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} placeholder="shpat_…" maxLength={200} />
          </label>
          <p aria-live="polite" className="text-sm text-destructive empty:hidden">
            {error}
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Checking…" : "Connect with token"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
