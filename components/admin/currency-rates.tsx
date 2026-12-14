"use client";

import { useCallback, useState } from "react";
import { Coins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageSection } from "@/components/ui/page-section";
import { StatusBadge } from "@/components/ui/status-badge";
import { toast } from "@/components/ui/toast";
import { errorMessage, settingsApi } from "@/components/settings/api";
import { ListSkeleton, LoadError, useLoad } from "@/components/settings/shared";
import type { AdminCurrencyRates, CurrencyRateDto } from "@/shared";

/** "1 Jan 1970": rates span years, so the year is always written. */
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayLabel = (d: string) => DAY.format(new Date(`${d}T00:00:00Z`));

/** Today on this computer, "YYYY-MM-DD": the form's default effective day. */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * The euro rates /ads converts with (owner 2026-12-14), platform-wide, platform admins only: one row per currency
 * (INR always, and every currency an ad account reports in), each with its current rate, a form to set a rate from a
 * day on, and the history. A day uses the latest rate whose effective day is on or before it; a day before a
 * currency's first rate shows in that currency on /ads. The server checks every value (server/data/currency-rates.ts).
 */
export function CurrencyRates() {
  const fetcher = useCallback(() => settingsApi.currencyRates(), []);
  const { state, reload } = useLoad(fetcher);
  // Saves return the fresh list; show it without a reload flash.
  const [fresh, setFresh] = useState<AdminCurrencyRates | null>(null);
  const data = fresh ?? (state.kind === "ready" ? state.data : null);

  if (state.kind === "loading") return <ListSkeleton label="Loading currency rates" />;
  if (state.kind === "forbidden") return <EmptyState icon={Coins} title="Platform admins only" description="Currency rates apply to every workspace." />;
  if (state.kind === "error") return <LoadError message={state.message} onRetry={reload} />;
  if (!data) return null;
  return (
    <PageSection
      id="currency-rates"
      title="Currency rates"
      description="1 euro in each currency. The ads report converts each day at the latest rate set on or before it; days before a currency's first rate stay in that currency."
      className="flex flex-col gap-6"
    >
      <ul className="-mx-5 divide-y divide-border">
        {data.currencies.map((c) => (
          <CurrencyRow key={c.currency} rate={c} onSaved={setFresh} />
        ))}
        <CurrencyRow rate={null} onSaved={setFresh} />
      </ul>
    </PageSection>
  );
}

/** One currency: its current rate, the form, the history. `rate` null: the row for a currency not listed yet. */
function CurrencyRow({ rate, onSaved }: { rate: CurrencyRateDto | null; onSaved: (r: AdminCurrencyRates) => void }) {
  const [currency, setCurrency] = useState(rate?.currency ?? "");
  const [perEur, setPerEur] = useState("");
  const [from, setFrom] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = rate?.history.find((h) => h.effectiveFrom <= today());
  const id = rate?.currency ?? "new";

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const code = currency.trim().toUpperCase();
      onSaved(await settingsApi.setCurrencyRate({ currency: code, perEur: perEur.trim(), effectiveFrom: from }));
      setPerEur("");
      if (!rate) setCurrency("");
      toast({ title: "Rate saved", detail: `1 EUR = ${perEur.trim()} ${code} from ${dayLabel(from)}.`, tone: "success" });
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the rate."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 px-5 py-4" aria-label={rate ? `${rate.currency} rates` : "Another currency"}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium text-foreground">{rate ? rate.currency : "Another currency"}</p>
        {rate?.inUse ? <StatusBadge tone="muted">Used by an ad account</StatusBadge> : null}
        <p className="text-sm text-muted-foreground">
          {rate ? (current ? `1 EUR = ${current.perEur} ${rate.currency} since ${dayLabel(current.effectiveFrom)}` : "No rate in effect today") : null}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end">
        {rate ? null : (
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground">Currency code</span>
            <Input value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={3} placeholder="USD" autoCapitalize="characters" />
          </label>
        )}
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">1 EUR in {rate?.currency ?? "it"}</span>
          <Input id={`${id}-rate`} value={perEur} onChange={(e) => setPerEur(e.target.value)} inputMode="decimal" placeholder="98" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">From</span>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <Button onClick={() => void save()} disabled={busy || !perEur.trim() || !from || currency.trim().length !== 3} className={rate ? "sm:col-start-4" : undefined}>
          {busy ? "Saving…" : "Set rate"}
        </Button>
      </div>
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">
        {error}
      </p>
      {rate?.history.length ? (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">History ({rate.history.length})</summary>
          <table className="mt-2 w-full text-left tabular-nums">
            <thead className="text-xs text-muted-foreground">
              <tr><th className="py-1 font-medium">From</th><th className="py-1 font-medium">1 EUR</th><th className="py-1 font-medium max-sm:hidden">Set by</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rate.history.map((h) => (
                <tr key={h.effectiveFrom}>
                  <td className="py-1.5">{dayLabel(h.effectiveFrom)}</td>
                  <td className="py-1.5">{h.perEur} {rate.currency}</td>
                  <td className="py-1.5 text-muted-foreground max-sm:hidden">{h.setBy ?? "Set up with the app"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </li>
  );
}
