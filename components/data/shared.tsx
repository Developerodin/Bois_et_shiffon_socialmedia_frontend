"use client";

/** A decimal string (or number) in its ISO currency; "—" when there is none. Never add amounts across currencies. */
export const money = (v: string | number | null | undefined, currency: string) =>
  v == null ? "—" : Number(v).toLocaleString(undefined, { style: "currency", currency });

/** `money` for a headline figure: from 10,000 without cents, so a large rupee amount stays on one line. */
export const headlineMoney = (v: string | number | null | undefined, currency: string) =>
  v == null || Math.abs(Number(v)) < 10_000 ? money(v, currency) : Number(v).toLocaleString(undefined, { style: "currency", currency, maximumFractionDigits: 0 });

/** One total with the previous period beside it: "1,234 · +12% vs 1,100 before". `about`: the same amount in another currency. */
export function Stat({ label, value, about, before, delta }: { label: string; value: string; about?: string; before?: string; delta?: string | null }) {
  return (
    <div className="flex flex-col">
      <span className="font-display text-2xl font-medium tabular-nums">{value}</span>
      {about ? <span className="text-sm tabular-nums text-muted-foreground">about {about}</span> : null}
      <span className="text-xs text-muted-foreground">{label}</span>
      {before !== undefined ? (
        <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">
          {delta ? `${delta} · ` : ""}was {before}
        </span>
      ) : null}
    </div>
  );
}
