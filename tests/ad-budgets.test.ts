import { describe, expect, it } from "vitest";
import { budgetShown, pacingLine, ratesNote } from "@/components/performance/ad-budgets";
import { googleAccountLabel } from "@/components/settings/source-pickers";
import type { AdBudgetsDto } from "@/shared";

describe("ad budgets", () => {
  it("pacing: on, under and over with the stale-rate note; no data, no rate; Google's paced like Meta's", () => {
    const ok = { platform: "META", state: "ok", through: "2026-10-10", spent: "500.00", expected: "1000.00", ratio: 0.5, status: "under", currency: "EUR", staleRateFrom: null } as const;
    expect(pacingLine(ok)).toMatch(/^Under pace: .+ spent through .+ expected by then \(50 %\)\.$/);
    expect(pacingLine({ ...ok, status: "over", ratio: 1.5, staleRateFrom: "2026-09-20" })).toMatch(/^Over pace: .*\(150 %\)\. Uses an exchange rate from /);
    expect(pacingLine({ platform: "META", state: "no_data" })).toBe("No ad data for this month yet.");
    expect(pacingLine({ platform: "META", state: "no_rate" })).toContain("No exchange rate");
    expect(pacingLine({ ...ok, platform: "GOOGLE" })).toBe(pacingLine(ok));
  });

  it("names its own exchange rates only when the account's money was converted", () => {
    const ok = { platform: "META", state: "ok", through: "2026-10-10", spent: "500.00", expected: "1000.00", ratio: 0.5, status: "under", currency: "EUR", staleRateFrom: null } as const;
    expect(ratesNote(ok, ["INR"])).toContain("European Central Bank's daily rates");
    expect(ratesNote(ok, ["EUR"])).toBe("");
    expect(ratesNote({ platform: "META", state: "no_data" }, ["INR"])).toBe("");
  });

  it("a platform's budget box only while the server shows the platform (Google Ads switched off → none); Meta's always", () => {
    const d: AdBudgetsDto = { month: "2026-12", budgets: [], pacing: [], defaultCurrency: "EUR", platforms: ["META"] };
    expect(budgetShown(d, "GOOGLE")).toBe(false);
    expect(budgetShown(d, "META")).toBe(true);
    expect(budgetShown({ ...d, platforms: ["META", "GOOGLE"] }, "GOOGLE")).toBe(true);
    // A server from before the field: shown, as before.
    expect(budgetShown({ ...d, platforms: undefined } as unknown as AdBudgetsDto, "GOOGLE")).toBe(true);
  });

  it("Google Ads: the picker's account line", () => {
    const a = { id: "1234567890", name: "Shop", currency: "EUR", timeZone: "Europe/Paris", viaManager: "9876543210", testAccount: false };
    expect(googleAccountLabel(a)).toBe("Shop (123-456-7890), EUR, Europe/Paris, via manager 987-654-3210");
    expect(googleAccountLabel({ ...a, name: "", viaManager: null, testAccount: true })).toBe("Unnamed (123-456-7890), EUR, Europe/Paris, test account");
  });

});
