"use client";

import { RollingNumber } from "@/components/data/rolling-number";

/** A decimal string (or number) in its ISO currency; "—" when there is none. Never add amounts across currencies. */
export const money = (v: string | number | null | undefined, currency: string) =>
  v == null ? "—" : Number(v).toLocaleString(undefined, { style: "currency", currency });

/** `money` for a headline figure: from 10,000 without cents, so a large rupee amount stays on one line. */
export const headlineMoney = (v: string | number | null | undefined, currency: string) =>
  v == null || Math.abs(Number(v)) < 10_000 ? money(v, currency) : Number(v).toLocaleString(undefined, { style: "currency", currency, maximumFractionDigits: 0 });

/** One total with the previous period beside it: "1,234 · +12% vs 1,100 before". The ads campaign panel makes `text-2xl` smaller from outside. */
export function Stat({ label, value, before, delta }: { label: string; value: string; before?: string; delta?: string | null }) {
  return (
    <div className="flex flex-col">
      <span className="font-display text-2xl font-medium tabular-nums"><RollingNumber className="block" text={value} /></span>
      <span className="text-xs text-muted-foreground">{label}</span>
      {before !== undefined ? (
        <span className="mt-0.5 text-xs tabular-nums text-muted-foreground">
          {delta ? `${delta} · ` : ""}was {before}
        </span>
      ) : null}
    </div>
  );
}
