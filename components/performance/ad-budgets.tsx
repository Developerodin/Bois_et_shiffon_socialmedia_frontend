"use client";

import { useCallback, useState } from "react";
import { errorMessage, request } from "@/components/settings/api";
import { ListSkeleton, LoadError, selectClass, useLoad } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageSection } from "@/components/ui/page-section";
import { RollingNumber } from "@/components/data/rolling-number";
import { money } from "@/components/data/shared";
import { cn } from "@/lib/utils";
import { AD_PLATFORMS, ECB_CURRENCIES, type AdBudgetPlatform, type AdBudgetsDto, type PacingDto, type SetAdBudgetBody } from "@/shared";

const CURRENCIES = ["EUR", ...ECB_CURRENCIES];
const MONTH = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const monthLabel = (m: string) => MONTH.format(new Date(`${m}-01T00:00:00Z`));
const dayLabel = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

/** One line on how a budget is pacing. Pure, so it can be checked without rendering. */
export function pacingLine(p: PacingDto | undefined): string {
  if (!p) return "";
  switch (p.state) {
    case "no_data": return "No ad data for this month yet.";
    case "no_rate": return "No exchange rate yet to compare the spend with this budget.";
    case "ok": {
      const word = p.status === "under" ? "Under pace" : p.status === "over" ? "Over pace" : "On pace";
      const stale = p.staleRateFrom ? ` Uses an exchange rate from ${dayLabel(p.staleRateFrom)}.` : "";
      return `${word}: ${money(p.spent, p.currency)} spent through ${dayLabel(p.through)}, ${money(p.expected, p.currency)} expected by then (${Math.round(p.ratio * 100)} %).${stale}`;
    }
  }
}

/**
 * Budgets, and the alerts on them, convert at the European Central Bank's daily rates; the tiles above at the rates an
 * admin set. So the same spend can read a little differently: said when the account's money has to be converted.
 */
export const ratesNote = (p: PacingDto | undefined, spentIn: string[]) =>
  p?.state === "ok" && spentIn.some((c) => c !== p.currency) ? " Spend is converted here at the European Central Bank's daily rates, so it can differ a little from the cost above." : "";

/**
 * What is spent of the month's budget, as a bar with a mark where the spending should be by the same day. Over the
 * budget the bar is full and the words say by how much. Nothing without figures to compare (pacingLine says why).
 */
export function BudgetBar({ amount, pacing: p }: { amount: number; pacing: PacingDto | undefined }) {
  if (!p || p.state !== "ok" || !(amount > 0)) return null;
  const spent = Number(p.spent) / amount;
  const mark = Math.min(1, Math.max(0, Number(p.expected) / amount)) * 100;
  const over = Number(p.spent) - amount;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs">
        <span className="font-medium"><RollingNumber text={`${Math.round(spent * 100)}%`} /> of the budget spent</span>
        {over > 0 ? `, ${money(over, p.currency)} over it` : ""}
      </p>
      <div aria-hidden="true">
        <div className="relative h-3 rounded-full bg-muted">
          {spent > 0 ? <div data-mark="x" className="h-full min-w-1 rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.min(1, spent) * 100}%` }} /> : null}
          <div className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card" style={{ left: `${mark}%` }} />
        </div>
        {/* Its words run towards the side with room. */}
        <p className="mt-2 text-xs text-muted-foreground" style={mark > 50 ? { textAlign: "right", paddingRight: `${100 - mark}%` } : { paddingLeft: `${mark}%` }}>
          Should be here by {dayLabel(p.through)}
        </p>
      </div>
    </div>
  );
}

/**
 * Does the server show this platform (Google Ads only while GOOGLE_ADS_ENABLED is on)? Its budget box is offered only
 * then. A response without `platforms` (a server from before it) shows every platform, as before.
 */
export const budgetShown = (d: AdBudgetsDto, platform: AdBudgetPlatform) => d.platforms?.includes(platform) ?? true;

/** The month's budgets, kept with the month they are for: a new month keeps the last one's until its own arrive (useLoad). */
export function useAdBudgets(base: string, month: string) {
  const fetcher = useCallback(() => request<AdBudgetsDto>(`${base}/ads/budgets?month=${month}`).then((budgets) => ({ month, budgets })), [base, month]);
  return { month, ...useLoad(fetcher) };
}

/**
 * The month's ad budget of one platform (each has its own tab), with its pacing (GET ads/budgets; ads.read). `load` is
 * the tab's own (useAdBudgets), so it starts with the figures instead of after them. `canEdit`
 * (commercial.manage; the server also needs ads.read) shows the form: an amount of 0 removes a budget. Nothing once
 * the server says the platform is switched off (budgetShown): it shows "Loading budgets" until then.
 */
export function AdBudgets({ base, load, platform, canEdit, spentIn = [] }: { base: string; load: ReturnType<typeof useAdBudgets>; platform: AdBudgetPlatform; canEdit: boolean; /** The ad accounts' own currencies. */ spentIn?: string[] }) {
  const { state, reload } = load;
  const month = state.kind === "ready" ? state.data.month : load.month;

  if (state.kind === "ready" && !budgetShown(state.data.budgets, platform)) return null;
  let body: React.ReactNode;
  if (state.kind === "loading") body = <ListSkeleton label="Loading budgets" rows={1} />;
  else if (state.kind === "forbidden") body = <p className="text-sm text-muted-foreground">You can&apos;t see ad budgets.</p>;
  else if (state.kind === "error") body = <LoadError message={state.message} onRetry={reload} />;
  else {
    const d = state.data.budgets;
    const b = d.budgets.find((x) => x.platform === platform);
    body = (
      <div className="flex flex-col gap-3">
        {b ? (
          <div data-draw className="flex flex-col gap-2 text-sm">
            <p className="font-medium"><RollingNumber text={money(b.amount, b.currency)} /></p>
            <BudgetBar amount={Number(b.amount)} pacing={d.pacing.find((p) => p.platform === platform)} />
            <p className="text-xs text-muted-foreground">{pacingLine(d.pacing.find((p) => p.platform === platform))}{ratesNote(d.pacing.find((p) => p.platform === platform), spentIn)}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No budget set for {monthLabel(month)}.</p>
        )}
        {canEdit ? <BudgetForm base={base} month={month} platform={platform} data={d} onSaved={reload} /> : null}
      </div>
    );
  }
  return (
    <PageSection id="ads-budgets" title={`${AD_PLATFORMS[platform].label} budget for ${monthLabel(month)}`} description="The month's ad budget, and how spend is pacing against it.">
      {body}
    </PageSection>
  );
}

function BudgetForm({ base, month, platform, data, onSaved }: { base: string; month: string; platform: AdBudgetPlatform; data: AdBudgetsDto; onSaved: () => void }) {
  const current = data.budgets.find((b) => b.platform === platform);
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = currency || current?.currency || data.defaultCurrency;

  const save = async (value: string) => {
    setBusy(true);
    setError("");
    try {
      await request(`${base}/ads/budgets`, { method: "PUT", body: JSON.stringify({ platform, month, amount: value, currency: chosen } satisfies SetAdBudgetBody) });
      setAmount("");
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Couldn't save the budget. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void save(amount.trim());
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-medium">
          Amount
          <Input inputMode="decimal" className="w-36" value={amount} placeholder={current?.amount ?? "0.00"} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          Currency
          <select className={cn(selectClass, "sm:w-auto")} value={chosen} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <Button type="submit" size="sm" disabled={busy || !amount.trim()}>{busy ? "Saving…" : "Save budget"}</Button>
        {current ? <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void save("0")}>Remove</Button> : null}
      </div>
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </form>
  );
}
