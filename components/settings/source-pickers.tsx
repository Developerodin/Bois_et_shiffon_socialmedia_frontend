"use client";

import { useCallback, useRef, useState } from "react";
import { FixProblem } from "@/components/data/fix-problem";
import { ApiError, errorMessage, request, type Connection } from "@/components/settings/api";
import { ListSkeleton, LoadError, selectClass, useLoad } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { brandApi } from "@/lib/data-api";
import { liveCause } from "@/lib/known-problem";
import { cn } from "@/lib/utils";
import {
  AD_PLATFORMS, adAccountShown, type AccountProblemId, DATA_SOURCE_SLUGS, type ChooseGoogleAdAccountBody, type ChooseMetaAdAccountBody, type ChooseSearchSiteBody, type ChooseSitePropertyBody,
  type DataSourceDto, type GoogleAdAccountsDto, type MetaAdAccountsDto, type SearchSitesDto, type SitePropertiesDto,
} from "@/shared";

/** What Analytics reads from a connected login, chosen in Connections (pick-source-dialog.tsx): the only place it is chosen. */

/** Why a picker's read or save failed, and the same again. */
type Failed = { text: string; cause?: AccountProblemId; again: () => void };
const failed = (e: unknown, fallback: string, again: () => void): Failed => ({ text: errorMessage(e, fallback), cause: e instanceof ApiError ? liveCause(e.data) : undefined, again });

/** The cause with how to fix it, else the server's words. Only people who manage connections choose. */
function PickerError({ error, adAccount, onReconnect }: { error: Failed | null; adAccount?: string; onReconnect: () => void }) {
  if (!error?.cause) return error ? <p role="alert" className="text-xs text-destructive">{error.text}</p> : null;
  return (
    <div role="alert">
      <FixProblem live cause={error.cause} provider="The platform" canManage pick={null} adAccount={async () => adAccount} onSync={error.again} onReconnect={onReconnect} onGone={() => {}} className="text-sm text-destructive" />
    </div>
  );
}

/**
 * Owners choose which connected Meta ad account (one connection per account) Analytics shows; opens on the one it shows now. GET meta-ads/accounts
 * reads Meta's live list so the choice shows its currency and zone, or that it is no longer readable; PUT data-sources/meta-ads checks it
 * again. The account shown now can be saved again: it picks up a currency or time zone changed at Meta. 409 (reconnect, not readable) and 429 (too many tries) show the server's message.
 */
export function MetaAdAccountPicker({ workspaceId, brandId, accounts, onSaved, onReconnect }: { workspaceId: string; brandId: string; accounts: Connection[]; onSaved: () => void; onReconnect: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const [picked, setPicked] = useState(accounts.find((c) => c.inAnalytics)?.id ?? "");
  const [live, setLive] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failed | null>(null);
  const asked = useRef(0);

  const pick = async (id: string) => {
    const mine = ++asked.current;
    setPicked(id);
    setLive(null);
    setError(null);
    if (!id) return;
    try {
      // The login can read several accounts; the connection is one of them (`connectionAccountId`).
      const d = await request<MetaAdAccountsDto>(`${base}/meta-ads/accounts?connectionId=${encodeURIComponent(id)}`);
      const a = d.accounts.find((x) => x.id === d.connectionAccountId);
      setLive({ id, text: a ? `Reports in ${a.currency}, ${a.timeZone} days.` : "Meta doesn't list this account as active any more." });
    } catch (e) {
      // One that comes after another account was picked isn't about the one shown.
      if (mine === asked.current) setError(failed(e, "Couldn't read the ad accounts. Try again.", () => void pick(id)));
    }
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await request<{ source: DataSourceDto }>(`${base}/data-sources/${AD_PLATFORMS.META.slug}`, { method: "PUT", body: JSON.stringify({ connectionId: picked } satisfies ChooseMetaAdAccountBody) });
      onSaved();
    } catch (e) {
      setError(failed(e, "Couldn't choose the ad account. Try again.", () => void save()));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="ads-account-pick" className="text-sm font-medium">Ad account</label>
      <div className="flex flex-wrap items-center gap-2">
        <select id="ads-account-pick" className={cn(selectClass, "sm:w-auto sm:min-w-72")} value={picked} onChange={(e) => void pick(e.target.value)}>
          <option value="">Pick an ad account</option>
          {accounts.map((c) => <option key={c.id} value={c.id}>{c.displayName}{c.accountId ? ` (${c.accountId})` : ""}</option>)}
        </select>
        <Button size="sm" disabled={busy || !picked} onClick={() => void save()}>{busy ? "Saving…" : "Use this account"}</Button>
      </div>
      {live?.id === picked ? <p className="text-xs text-muted-foreground">{live.text}</p> : null}
      <p className="text-xs text-muted-foreground">The first sync reads the last 180 days; older days, up to 37 months back, follow in the background.</p>
      <PickerError error={error} adAccount={accounts.find((c) => c.id === picked)?.accountId ?? undefined} onReconnect={onReconnect} />
    </div>
  );
}

/**
 * Owners choose one Google Ads account for the brand: a connected Google login, then one of the accounts it reaches
 * (GET google-ads/accounts, cached on the server for 10 minutes; "Refresh list" sends refresh=1, which the server
 * honours once the list is a minute old), then Save (PUT data-sources/google-ads). An answer for a login picked
 * earlier is dropped when a later pick's lands first. The server's own messages (not set up yet, too many accounts,
 * reconnect, too many tries) are shown as given.
 */
export function GoogleAdsPicker({ workspaceId, brandId, logins, onSaved, onReconnect }: { workspaceId: string; brandId: string; logins: Connection[]; onSaved: () => void; onReconnect: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const [login, setLogin] = useState("");
  const [list, setList] = useState<GoogleAdAccountsDto["accounts"] | null>(null);
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failed | null>(null);
  const asked = useRef(0);

  const read = async (id: string, refresh = false) => {
    const mine = ++asked.current;
    setLogin(id);
    setAccount("");
    setError(null);
    if (!refresh) setList(null);
    if (!id) return;
    setLoading(true);
    try {
      const d = await request<GoogleAdAccountsDto>(`${base}/google-ads/accounts?connectionId=${encodeURIComponent(id)}${refresh ? "&refresh=1" : ""}`);
      if (mine === asked.current) setList(d.accounts);
    } catch (e) {
      if (mine === asked.current) setError(failed(e, "Couldn't read the Google Ads accounts. Try again.", () => void read(id, true))); // past the refusal the server keeps (once it is a minute old)
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await request<{ source: DataSourceDto }>(`${base}/data-sources/${AD_PLATFORMS.GOOGLE.slug}`, {
        method: "PUT",
        body: JSON.stringify({ connectionId: login, customerId: account } satisfies ChooseGoogleAdAccountBody),
      });
      onSaved();
    } catch (e) {
      setError(failed(e, "Couldn't choose the Google Ads account. Try again.", () => void save()));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="google-ads-login" className="text-sm font-medium">Google login</label>
      <select id="google-ads-login" className={cn(selectClass, "sm:w-auto sm:min-w-72")} value={login} onChange={(e) => void read(e.target.value)}>
        <option value="">Pick a login</option>
        {logins.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
      </select>
      {loading && !list ? <ListSkeleton label="Loading Google Ads accounts" rows={1} /> : null}
      {list ? (
        list.length ? (
          <>
            <label htmlFor="google-ads-account" className="text-sm font-medium">Ad account</label>
            <div className="flex flex-wrap items-center gap-2">
              <select id="google-ads-account" className={cn(selectClass, "sm:w-auto sm:min-w-72")} value={account} onChange={(e) => { setAccount(e.target.value); setError(null); }}>
                <option value="">Pick an ad account</option>
                {list.map((a) => (
                  <option key={a.id} value={a.id}>
                    {googleAccountLabel(a)}
                  </option>
                ))}
              </select>
              <Button size="sm" disabled={busy || !account} onClick={() => void save()}>{busy ? "Saving…" : "Use this account"}</Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">This login reaches no active Google Ads account.</p>
        )
      ) : null}
      {list ? (
        <Button size="sm" variant="ghost" className="self-start" disabled={loading} onClick={() => void read(login, true)}>
          {loading ? "Refreshing…" : "Refresh list"}
        </Button>
      ) : null}
      <p className="text-xs text-muted-foreground">The first sync reads the last 180 days.</p>
      <PickerError error={error} onReconnect={onReconnect} />
    </div>
  );
}

/** One Google Ads account in the picker: name, id, currency, zone, the manager it is reached through, test. */
export function googleAccountLabel(a: GoogleAdAccountsDto["accounts"][number]): string {
  const via = a.viaManager ? `, via manager ${adAccountShown("GOOGLE", a.viaManager)}` : "";
  return `${a.name || "Unnamed"} (${adAccountShown("GOOGLE", a.id)}), ${a.currency}, ${a.timeZone}${via}${a.testAccount ? ", test account" : ""}`;
}

/** What was saved while the Google dialog is open: the property's id, the site's address. */
export type SavedSites = { website?: string; site?: string };
const WHAT = { website: "website", site: "search site" };
const SAVED = { website: "Website chosen.", site: "Search site chosen; its numbers arrive after the first sync." };
const PARTS = ["website", "site"] as const;
/** In words, for the Connections banner. */
export const savedSitesText = (saved: SavedSites) => PARTS.filter((k) => saved[k]).map((k) => SAVED[k]).join(" ");

type SitesProps = {
  /** Saved since the dialog opened, also through another login. */
  saved: SavedSites;
  onReconnect: () => void;
  /** What this press saved; `done`: nothing failed. */
  onSaved: (saved: SavedSites, done: boolean) => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onCancel: () => void;
};

/**
 * The website (a Google Analytics property) and the search site (Search Console) the brand's numbers come from, in one
 * step. `logins`: the working Google logins, the one just connected first.
 */
export function GoogleSourcesPicker({ workspaceId, brandId, logins, ...sites }: SitesProps & { workspaceId: string; brandId: string; logins: Connection[] }) {
  const [login, setLogin] = useState(logins[0].id);
  return (
    <div className="flex flex-col gap-4">
      {logins.length > 1 ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="google-login" className="text-sm font-medium">Google login</label>
          <select id="google-login" className={selectClass} disabled={sites.busy} value={login} onChange={(e) => setLogin(e.target.value)}>
            {logins.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
          </select>
        </div>
      ) : null}
      <LoginSources key={login} base={brandApi(workspaceId, brandId)} connectionId={login} {...sites} />
    </div>
  );
}

/**
 * One login's two lists, read and saved apart: a login without one of the permissions, or a list that fails, leaves the
 * other usable. Either may stay empty. Nothing is suggested: only what is chosen already shows as picked, because a login
 * often sees other companies' sites. After a half-failed Save the saved one counts as chosen, so Save sends only the other.
 */
function LoginSources({ base, connectionId, saved, onSaved, busy, onBusy, onCancel, onReconnect }: SitesProps & { base: string; connectionId: string }) {
  const id = encodeURIComponent(connectionId);
  const properties = useLoad(useCallback(() => request<SitePropertiesDto>(`${base}/google/analytics/properties?connectionId=${id}`), [base, id]));
  const sites = useLoad(useCallback(() => request<SearchSitesDto>(`${base}/google/sites?connectionId=${id}`), [base, id]));
  const [picked, setPicked] = useState<SavedSites>({});
  const [error, setError] = useState("");

  const now = {
    website: saved.website ?? (properties.state.kind === "ready" ? properties.state.data.chosen ?? "" : ""),
    site: saved.site ?? (sites.state.kind === "ready" ? sites.state.data.chosen ?? "" : ""),
  };
  const changed = (k: keyof SavedSites) => (picked[k] && picked[k] !== now[k] ? picked[k] : null);
  const website = changed("website");
  const site = changed("site");

  async function save() {
    onBusy(true);
    setError("");
    const put = (path: string, body: object) =>
      request(`${base}/${path}`, { method: "PUT", body: JSON.stringify(body) }).then(() => null, (e: unknown) => errorMessage(e, "Try again."));
    // Side by side, each with its own answer: null saved, text why not, undefined not asked.
    const [w, s] = await Promise.all([
      website ? put("google/analytics", { connectionId, propertyId: website } satisfies ChooseSitePropertyBody) : undefined,
      site ? put(`data-sources/${DATA_SOURCE_SLUGS.SEARCH_CONSOLE}`, { connectionId, siteUrl: site } satisfies ChooseSearchSiteBody) : undefined,
    ]);
    const why = { website: w, site: s };
    const ok: SavedSites = { ...(w === null && { website: website! }), ...(s === null && { site: site! }) };
    const failed = PARTS.filter((k) => why[k]).map((k) => `The ${WHAT[k]} wasn't saved. ${why[k]}`);
    onBusy(false);
    setError(failed.length ? [savedSitesText(ok), ...failed].filter(Boolean).join(" ") : "");
    onSaved(ok, !failed.length);
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (!busy && (website || site)) void save(); }}>
      <div className="flex flex-col gap-2">
        <label htmlFor="google-website" className="text-sm font-medium">Website (Google Analytics)</label>
        {properties.state.kind === "loading" ? <ListSkeleton label="Loading your websites" rows={1} />
          : properties.state.kind === "error" ? <LoadError message={properties.state.message} onRetry={properties.reload} problem={{ cause: properties.state.cause, canManage: true, pick: null, onReconnect }} />
          : properties.state.kind === "forbidden" ? <p className="text-sm text-muted-foreground">You can&apos;t choose the website.</p>
          : !properties.state.data.properties.length && !now.website ? <p className="text-sm text-muted-foreground">This login has no website in Google Analytics.</p>
          : (
            <select id="google-website" className={selectClass} disabled={busy} value={picked.website ?? now.website} onChange={(e) => setPicked((p) => ({ ...p, website: e.target.value }))}>
              {now.website ? null : <option value="">None</option>}
              {/* Chosen through another login, or gone from this one: shown as it is, never as another website. */}
              {now.website && !properties.state.data.properties.some((p) => p.id === now.website) ? <option value={now.website}>{properties.state.data.chosenName || now.website} (not in this login&apos;s list)</option> : null}
              {properties.state.data.properties.map((p) => <option key={p.id} value={p.id}>{`${p.name} (${[p.account, p.id.replace("properties/", "")].filter(Boolean).join(", ")})`}</option>)}
            </select>
          )}
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="google-site" className="text-sm font-medium">Search site (Search Console)</label>
        {sites.state.kind === "loading" ? <ListSkeleton label="Loading your search sites" rows={1} />
          : sites.state.kind === "error" ? <LoadError message={sites.state.message} onRetry={sites.reload} />
          : sites.state.kind === "forbidden" ? <p className="text-sm text-muted-foreground">You can&apos;t choose the search site.</p>
          : !sites.state.data.sites.length && !now.site ? <p className="text-sm text-muted-foreground">This login has no verified site in Search Console.</p>
          : (
            <select id="google-site" className={selectClass} disabled={busy} value={picked.site ?? now.site} onChange={(e) => setPicked((p) => ({ ...p, site: e.target.value }))}>
              {now.site ? null : <option value="">None</option>}
              {now.site && !sites.state.data.sites.some((s) => s.siteUrl === now.site) ? <option value={now.site}>{now.site} (not in this login&apos;s list)</option> : null}
              {sites.state.data.sites.map((s) => <option key={s.siteUrl} value={s.siteUrl}>{s.siteUrl}</option>)}
            </select>
          )}
      </div>
      <p className="text-xs text-muted-foreground">This login may also see other companies&apos; websites, so check the names. Leave one on None if the brand doesn&apos;t use it. A new search site starts fresh with the last 90 days, then older days follow in the background; the old one&apos;s numbers are kept.</p>
      <p role="alert" className="text-sm text-destructive empty:hidden">{error}</p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy || !(website || site)}>{busy ? "Saving…" : "Save"}</Button>
      </DialogFooter>
    </form>
  );
}
