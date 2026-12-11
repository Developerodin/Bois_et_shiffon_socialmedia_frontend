"use client";

import { useCallback, useRef, useState } from "react";
import { errorMessage, request, type Connection } from "@/components/settings/api";
import { ListSkeleton, LoadError, selectClass, useLoad } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { brandApi } from "@/lib/data-api";
import { cn } from "@/lib/utils";
import {
  AD_PLATFORMS, adAccountShown, DATA_SOURCE_SLUGS, type ChooseGoogleAdAccountBody, type ChooseMetaAdAccountBody, type ChooseSearchSiteBody, type ChooseSitePropertyBody,
  type DataSourceDto, type GoogleAdAccountsDto, type MetaAdAccountsDto, type SearchSitesDto, type SitePropertiesDto,
} from "@/shared";

/** What Analytics reads from a connected login, chosen in Connections (pick-source-dialog.tsx): the only place it is chosen. */

/**
 * Owners choose which connected Meta ad account (one connection per account) Analytics shows; opens on the one it shows now. GET meta-ads/accounts
 * reads Meta's live list so the choice shows its currency and zone, or that it is no longer readable; PUT data-sources/meta-ads checks it
 * again. 409 (reconnect, not readable) and 429 (too many tries) show the server's message.
 */
export function MetaAdAccountPicker({ workspaceId, brandId, accounts, onSaved }: { workspaceId: string; brandId: string; accounts: Connection[]; onSaved: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const [picked, setPicked] = useState(accounts.find((c) => c.inAnalytics)?.id ?? "");
  const [live, setLive] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pick = async (id: string) => {
    setPicked(id);
    setLive(null);
    setError("");
    if (!id) return;
    try {
      // The login can read several accounts; the connection is one of them (`connectionAccountId`).
      const d = await request<MetaAdAccountsDto>(`${base}/meta-ads/accounts?connectionId=${encodeURIComponent(id)}`);
      const a = d.accounts.find((x) => x.id === d.connectionAccountId);
      setLive({ id, text: a ? `Reports in ${a.currency}, ${a.timeZone} days.` : "Meta doesn't list this account as active any more." });
    } catch (e) {
      setError(errorMessage(e, "Couldn't read the ad accounts. Try again."));
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await request<{ source: DataSourceDto }>(`${base}/data-sources/${AD_PLATFORMS.META.slug}`, { method: "PUT", body: JSON.stringify({ connectionId: picked } satisfies ChooseMetaAdAccountBody) });
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Couldn't choose the ad account. Try again."));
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
        <Button size="sm" disabled={busy || !picked || accounts.some((c) => c.id === picked && c.inAnalytics)} onClick={() => void save()}>{busy ? "Saving…" : "Use this account"}</Button>
      </div>
      {live?.id === picked ? <p className="text-xs text-muted-foreground">{live.text}</p> : null}
      <p className="text-xs text-muted-foreground">The first sync reads the last 180 days.</p>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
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
export function GoogleAdsPicker({ workspaceId, brandId, logins, onSaved }: { workspaceId: string; brandId: string; logins: Connection[]; onSaved: () => void }) {
  const base = brandApi(workspaceId, brandId);
  const [login, setLogin] = useState("");
  const [list, setList] = useState<GoogleAdAccountsDto["accounts"] | null>(null);
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const asked = useRef(0);

  const read = async (id: string, refresh = false) => {
    const mine = ++asked.current;
    setLogin(id);
    setAccount("");
    setError("");
    if (!refresh) setList(null);
    if (!id) return;
    setLoading(true);
    try {
      const d = await request<GoogleAdAccountsDto>(`${base}/google-ads/accounts?connectionId=${encodeURIComponent(id)}${refresh ? "&refresh=1" : ""}`);
      if (mine === asked.current) setList(d.accounts);
    } catch (e) {
      if (mine === asked.current) setError(errorMessage(e, "Couldn't read the Google Ads accounts. Try again."));
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  };
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await request<{ source: DataSourceDto }>(`${base}/data-sources/${AD_PLATFORMS.GOOGLE.slug}`, {
        method: "PUT",
        body: JSON.stringify({ connectionId: login, customerId: account } satisfies ChooseGoogleAdAccountBody),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Couldn't choose the Google Ads account. Try again."));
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
              <select id="google-ads-account" className={cn(selectClass, "sm:w-auto sm:min-w-72")} value={account} onChange={(e) => setAccount(e.target.value)}>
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
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

/** One Google Ads account in the picker: name, id, currency, zone, the manager it is reached through, test. */
export function googleAccountLabel(a: GoogleAdAccountsDto["accounts"][number]): string {
  const via = a.viaManager ? `, via manager ${adAccountShown("GOOGLE", a.viaManager)}` : "";
  return `${a.name || "Unnamed"} (${adAccountShown("GOOGLE", a.id)}), ${a.currency}, ${a.timeZone}${via}${a.testAccount ? ", test account" : ""}`;
}

/**
 * The website (a Google Analytics property) and the search site (Search Console) the brand's numbers come from, in one
 * step. `logins`: the working Google logins, the one just connected first.
 */
export function GoogleSourcesPicker({ workspaceId, brandId, logins, onSaved, onPartial, onCancel }: {
  workspaceId: string;
  brandId: string;
  logins: Connection[];
  /** Everything chosen was saved; what, in words. */
  onSaved: (text: string) => void;
  /** One was saved and the other failed: what was saved, if the person leaves it there. */
  onPartial: (text: string) => void;
  onCancel: () => void;
}) {
  const [login, setLogin] = useState(logins[0].id);
  return (
    <div className="flex flex-col gap-4">
      {logins.length > 1 ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="google-login" className="text-sm font-medium">Google login</label>
          <select id="google-login" className={selectClass} value={login} onChange={(e) => setLogin(e.target.value)}>
            {logins.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
          </select>
        </div>
      ) : null}
      <LoginSources key={login} base={brandApi(workspaceId, brandId)} connectionId={login} onSaved={onSaved} onPartial={onPartial} onCancel={onCancel} />
    </div>
  );
}

const SAVED = { website: "Website chosen.", site: "Search site chosen; its numbers arrive after the first sync." };

/**
 * One login's two lists, read and saved apart: a login without one of the permissions, or a list that fails, leaves the
 * other usable. Either may stay empty. Nothing is suggested: only what is chosen already shows as picked, because a login
 * often sees other companies' sites. After a half-failed Save the saved one counts as chosen, so Save sends only the other.
 */
function LoginSources({ base, connectionId, onSaved, onPartial, onCancel }: { base: string; connectionId: string; onSaved: (text: string) => void; onPartial: (text: string) => void; onCancel: () => void }) {
  const id = encodeURIComponent(connectionId);
  const properties = useLoad(useCallback(() => request<SitePropertiesDto>(`${base}/google/analytics/properties?connectionId=${id}`), [base, id]));
  const sites = useLoad(useCallback(() => request<SearchSitesDto>(`${base}/google/sites?connectionId=${id}`), [base, id]));
  const [saved, setSaved] = useState<{ website?: string; site?: string }>({});
  const [picked, setPicked] = useState<{ website?: string; site?: string }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const now = {
    website: saved.website ?? (properties.state.kind === "ready" ? properties.state.data.chosen ?? "" : ""),
    site: saved.site ?? (sites.state.kind === "ready" ? sites.state.data.chosen ?? "" : ""),
  };
  const changed = (k: "website" | "site") => (picked[k] && picked[k] !== now[k] ? picked[k] : null);
  const website = changed("website");
  const site = changed("site");

  async function save() {
    setBusy(true);
    setError("");
    const done: string[] = [];
    const failed: string[] = [];
    const put = async (k: "website" | "site", value: string, what: string, path: string, body: object) => {
      try {
        await request(`${base}/${path}`, { method: "PUT", body: JSON.stringify(body) });
        done.push(SAVED[k]);
        setSaved((s) => ({ ...s, [k]: value }));
      } catch (e) {
        failed.push(`The ${what} wasn't saved. ${errorMessage(e, "Try again.")}`);
      }
    };
    if (website) await put("website", website, "website", "google/analytics", { connectionId, propertyId: website } satisfies ChooseSitePropertyBody);
    if (site) await put("site", site, "search site", `data-sources/${DATA_SOURCE_SLUGS.SEARCH_CONSOLE}`, { connectionId, siteUrl: site } satisfies ChooseSearchSiteBody);
    setBusy(false);
    if (!failed.length) return onSaved(done.join(" "));
    if (done.length) onPartial(done.join(" "));
    setError([...done, ...failed].join(" "));
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (!busy && (website || site)) void save(); }}>
      <div className="flex flex-col gap-2">
        <label htmlFor="google-website" className="text-sm font-medium">Website (Google Analytics)</label>
        {properties.state.kind === "loading" ? <ListSkeleton label="Loading your websites" rows={1} />
          : properties.state.kind === "error" ? <LoadError message={properties.state.message} onRetry={properties.reload} />
          : properties.state.kind === "forbidden" ? <p className="text-sm text-muted-foreground">You can&apos;t choose the website.</p>
          : !properties.state.data.properties.length ? <p className="text-sm text-muted-foreground">This login has no website in Google Analytics.</p>
          : (
            <select id="google-website" className={selectClass} disabled={busy} value={picked.website ?? now.website} onChange={(e) => setPicked((p) => ({ ...p, website: e.target.value }))}>
              {now.website ? null : <option value="">None</option>}
              {properties.state.data.properties.map((p) => <option key={p.id} value={p.id}>{`${p.name} (${[p.account, p.id.replace("properties/", "")].filter(Boolean).join(", ")})`}</option>)}
            </select>
          )}
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="google-site" className="text-sm font-medium">Search site (Search Console)</label>
        {sites.state.kind === "loading" ? <ListSkeleton label="Loading your search sites" rows={1} />
          : sites.state.kind === "error" ? <LoadError message={sites.state.message} onRetry={sites.reload} />
          : sites.state.kind === "forbidden" ? <p className="text-sm text-muted-foreground">You can&apos;t choose the search site.</p>
          : !sites.state.data.sites.length ? <p className="text-sm text-muted-foreground">This login has no verified site in Search Console.</p>
          : (
            <select id="google-site" className={selectClass} disabled={busy} value={picked.site ?? now.site} onChange={(e) => setPicked((p) => ({ ...p, site: e.target.value }))}>
              {now.site ? null : <option value="">None</option>}
              {/* Chosen through another login that sees a site this one doesn't. */}
              {now.site && !sites.state.data.sites.some((s) => s.siteUrl === now.site) ? <option value={now.site}>{now.site} (another login)</option> : null}
              {sites.state.data.sites.map((s) => <option key={s.siteUrl} value={s.siteUrl}>{s.siteUrl}</option>)}
            </select>
          )}
      </div>
      <p className="text-xs text-muted-foreground">This login may also see other companies&apos; websites, so check the names. Leave one on None if the brand doesn&apos;t use it. A new search site starts fresh with the last 90 days; the old one&apos;s numbers are kept.</p>
      <p role="alert" className="text-sm text-destructive empty:hidden">{error}</p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy || !(website || site)}>{busy ? "Saving…" : "Save"}</Button>
      </DialogFooter>
    </form>
  );
}
