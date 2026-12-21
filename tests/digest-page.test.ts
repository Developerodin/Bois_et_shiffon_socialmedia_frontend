import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DigestView } from "@/components/digest/digest-view";
import { navFor } from "@/lib/nav";
import type { DigestDto } from "@/shared";

const week = { from: "2026-11-16", to: "2026-11-22" };
const digest: DigestDto = {
  id: "d1",
  weekStart: "2026-11-16",
  createdAt: "2026-11-23T08:10:00.000Z",
  body: {
    brands: [
      {
        brandId: "b1",
        brandName: "Bois & Chiffons",
        week,
        sections: [
          { kind: "content", key: "brand.read", published: 4, scheduled: 2, awaitingApproval: 1 },
          { kind: "tasks", key: "tasks.read", crm: false, done: 3, open: 5, overdue: 1, overdueTasks: [{ id: "t1", title: "Fix the footer" }] },
          { kind: "sales", key: "crm.read", data: [{ currency: "EUR", orders: 12, netSales: "840.00" }, { currency: "USD", orders: 1, netSales: "40.00" }] },
          { kind: "ads", key: "ads.read", data: null },
        ],
      },
    ],
  },
};

describe("digest page", () => {
  it("renders the sections present, currencies apart, and No data yet for a source never synced", () => {
    const html = renderToStaticMarkup(createElement(DigestView, { digests: [digest] }));
    expect(html).toContain("Bois &amp; Chiffons");
    expect(html).toContain("Fix the footer");
    expect(html).toContain("EUR net (12 orders)");
    expect(html).toContain("USD net (1 orders)");
    expect(html).toContain("No data yet");
    expect(html).not.toContain("Search");
  });

  it("says through which day a platform is synced when it stops before the week's end (owner N5)", () => {
    const brand = digest.body.brands[0];
    const row = { currency: "EUR", spend: "120.00", purchases: 4, purchaseValue: "300.00", roas: 2.5 };
    const ads = { kind: "ads" as const, key: "ads.read" as const, data: [row], google: [row], through: { GOOGLE: "2026-11-20" } };
    const html = renderToStaticMarkup(createElement(DigestView, { digests: [{ ...digest, body: { brands: [{ ...brand, sections: [ads] }] } }] }));
    expect(html.match(/Synced through/g)).toHaveLength(1);
    expect(html.indexOf("Synced through")).toBeGreaterThan(html.indexOf("Google Ads"));
    // Synced only up to a day before the week: no data yet with that day, never "No spend" (review D1).
    const stalled = { ...ads, data: null, google: [], through: { META: "2026-11-10" } };
    const html2 = renderToStaticMarkup(createElement(DigestView, { digests: [{ ...digest, body: { brands: [{ ...brand, sections: [stalled] }] } }] }));
    expect(html2).toMatch(/Meta Ads.*No data for this week yet \(synced through 10 Nov\)/);
    expect(html2.match(/No spend this week/g)).toHaveLength(1); // Google's, a real week without spend
  });

  it("shows the week before as 'was' where it is covered, and one line saying why where it isn't (owner 2026-12-08)", () => {
    const brand = digest.body.brands[0];
    const row = (spend: string) => ({ currency: "EUR", spend, purchases: 4, purchaseValue: "300.00", roas: 2.5 });
    const ads = { kind: "ads" as const, key: "ads.read" as const, data: [row("120.00")], google: [row("30.00")], was: { META: [row("100.00")], GOOGLE: null } };
    const m = (clicks: number) => ({ clicks, impressions: 1000, ctr: 0.05, position: 3 });
    const range = { from: "2026-11-14", to: "2026-11-20" };
    const covered = { kind: "seo" as const, key: "analytics.read" as const, data: { range, totals: m(50), previous: m(40), previousCovered: true } };
    const render = (sections: object[]) => renderToStaticMarkup(createElement(DigestView, { digests: [{ ...digest, body: { brands: [{ ...brand, sections }] } }] } as never));
    const html = render([covered, ads]);
    expect(html).toMatch(/120\.00<span[^>]*>was 100\.00<\/span>/);
    expect(html).toMatch(/>50<span[^>]*>was 40<\/span>/);
    expect(html.match(/No comparison with the week before/g)).toHaveLength(1); // Google's
    expect(html).toContain("No comparison with the week before: it is before the synced ad history.");
    // Synced for part of the week only: compared with as many days, not a week.
    const part = render([{ ...ads, through: { META: "2026-11-20", GOOGLE: "2026-11-20" }, previousDays: { META: 5, GOOGLE: 5 } }]);
    expect(part).toContain("Synced through 20 Nov, so compared with the 5 days before.");
    expect(part).toContain("No comparison with the 5 days before: they are before the synced ad history.");
    const uncovered = render([{ ...covered, data: { range, totals: m(50), previousCovered: false, dataFrom: "2026-11-01" } }]);
    expect(uncovered).toContain("No comparison with the week before: Search Console data starts 1 Nov 2026.");
    expect(uncovered).not.toContain("was ");
    // Stored before the coverage flag: no "was", no line.
    const old = render([{ ...covered, data: { range, totals: m(50), previous: m(40) } }]);
    expect(old).not.toContain("was ");
    expect(old).not.toContain("No comparison");
  });

  it("lists the week's ads alerts under the ads figures, as text", () => {
    const brand = digest.body.brands[0];
    const ads = {
      kind: "ads" as const, key: "ads.read" as const, data: [{ currency: "EUR", spend: "120.00", purchases: 4, purchaseValue: "300.00", roas: 2.5 }],
      alerts: [{ kind: "SPEND_UP" as const, text: "Ad spend up 64% on act_1 <b>x</b>", firstDay: "2026-11-21", lastDay: "2026-11-21" }], moreAlerts: 2,
    };
    const html = renderToStaticMarkup(createElement(DigestView, { digests: [{ ...digest, body: { brands: [{ ...brand, sections: [ads] }] } }] }));
    expect(html).toContain("EUR spent (4 purchases)");
    expect(html).toContain("Ad spend up 64% on act_1 &lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain("2 more in the Performance report");
    // A stored body without alerts renders as before.
    const before = renderToStaticMarkup(createElement(DigestView, { digests: [digest] }));
    expect(before).toContain("No data yet");
    expect(before).not.toContain("more in the Performance report");
  });

  it("Google Ads is its own block beside Meta's, and Meta's is left out for a brand without a Meta account", () => {
    const brand = digest.body.brands[0];
    const row = (spend: string, purchases: number) => [{ currency: "EUR", spend, purchases, purchaseValue: "0.00", roas: null }];
    const render = (extra: object) =>
      renderToStaticMarkup(createElement(DigestView, { digests: [{ ...digest, body: { brands: [{ ...brand, sections: [{ kind: "ads" as const, key: "ads.read" as const, data: row("120.00", 4), ...extra }] }] } }] }));
    const both = render({ google: row("30.00", 2.47) });
    expect(both).toContain("Meta Ads");
    expect(both).toContain("Google Ads");
    expect(both).toContain("EUR spent (2.5 purchases)");
    const googleOnly = render({ data: null, google: row("30.00", 2), hasMeta: false });
    expect(googleOnly).not.toContain("Meta Ads");
    expect(googleOnly).toContain("Google Ads");
  });

  it("a digest built after the VAT split shows net excl. VAT, and no revenue when it isn't known", () => {
    const brand = digest.body.brands[0];
    const sales = { kind: "sales" as const, key: "crm.read" as const, data: [
      { currency: "EUR", orders: 12, netExVat: "700.00", exVatFrom: "2026-11-18", exVatMissing: 2 },
      { currency: "USD", orders: 1, netExVat: null, exVatFrom: "2026-11-23" },
    ] };
    const html = renderToStaticMarkup(createElement(DigestView, { digests: [{ ...digest, body: { brands: [{ ...brand, sections: [sales] }] } }] }));
    expect(html).toContain("EUR net excl. VAT from 2026-11-18 (12 orders, 2 left out: VAT unreadable)");
    expect(html).toContain("700.00");
    expect(html).toContain("USD net excl. VAT from 2026-11-23 (1 orders)");
    expect(html).not.toContain("840.00");
  });

  it("says when there is nothing yet, and has its own title", () => {
    expect(renderToStaticMarkup(createElement(DigestView, { digests: [] }))).toContain("first digest arrives on Monday");
    expect(navFor("/digest").title).toBe("Weekly digest");
  });
});
