// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), setActiveContext: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, refresh: m.refresh }) }));
vi.mock("@/components/context/api", () => ({ setActiveContext: m.setActiveContext }));

import { DigestView } from "@/components/digest/digest-view";
import { FeaturesProvider } from "@/components/shell/features";
import { navFor } from "@/lib/nav";
import type { DigestBrand, DigestDto, DigestSection } from "@/shared";

const week = { from: "2026-11-16", to: "2026-11-22" };
const brand = (sections: DigestSection[], extra: Partial<DigestBrand> = {}): DigestBrand => ({ brandId: "b1", brandName: "Bois & Chiffons", week, sections, ...extra });
const digest = (...brands: DigestBrand[]): DigestDto => ({ id: brands[0]?.week.from ?? "d", weekStart: "2026-11-16", createdAt: "2026-11-23T08:10:00.000Z", body: { brands } });
const show = (digests: DigestDto[], features = ["tasks", "ads"]) =>
  render(<FeaturesProvider features={features}><DigestView digests={digests} workspaceId="w" activeBrandId="b1" year={2026} /></FeaturesProvider>).container;
/** The page's text with one business holding these sections. */
const text = (...sections: DigestSection[]) => { cleanup(); return show([digest(brand(sections))]).textContent!; };
const row = (spend: string, purchases = 4) => ({ currency: "EUR", spend, purchases, purchaseValue: "300.00", roas: 2.5 });
const old: DigestSection[] = [
  { kind: "content", key: "brand.read", published: 4, scheduled: 2, awaitingApproval: 1 },
  { kind: "tasks", key: "tasks.read", crm: false, done: 3, open: 5, overdue: 1, overdueTasks: [{ id: "t1", title: "Fix the footer" }] },
  { kind: "sales", key: "crm.read", data: [{ currency: "EUR", orders: 12, netSales: "840.00" }, { currency: "USD", orders: 1, netSales: "40.00" }] },
  { kind: "ads", key: "ads.read", data: null },
];

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("digest page", () => {
  it("renders the sections present, currencies apart, and No data yet for a source never synced", () => {
    const t = text(...old);
    expect(t).toContain("Bois & Chiffons");
    expect(t).toContain("16–22 November");
    expect(t).toContain("Fix the footer");
    expect(t).toContain("Sales, VAT included€840 + US$4013 orders");
    expect(t).toContain("Ad spend, Meta—No data yet");
    expect(t).toContain("3 tasks done in the week, 5 still open.");
    expect(t).not.toContain("Google");
  });

  it("says through which day a platform is synced when it stops before the week's end (owner N5)", () => {
    const ads = { kind: "ads" as const, key: "ads.read" as const, data: [row("120.00")], google: [row("120.00")], through: { GOOGLE: "2026-11-20" } };
    expect(text(ads)).toContain("Google ad figures stop at 20 November.");
    expect(text(ads)).not.toContain("Meta ad figures stop");
    // Synced only up to a day before the week: no data yet with that day, never "No spend" (review D1).
    const stalled = text({ ...ads, data: null, google: [], through: { META: "2026-11-10" } });
    expect(stalled).toContain("Ad spend, Meta—No data for this week yet (read up to 10 November)");
    expect(stalled.match(/No spend/g)).toHaveLength(1); // Google's, a real week without spend
  });

  it("shows how each figure moved where the week before is covered, and why not where it isn't (owner 2026-12-08)", () => {
    const ads = { kind: "ads" as const, key: "ads.read" as const, data: [row("120.00")], google: [row("30.00")], was: { META: [row("100.00")], GOOGLE: null } };
    const c = (clicks: number) => ({ clicks, impressions: 1000, ctr: 0.05, position: 3 });
    const seo = { kind: "seo" as const, key: "analytics.read" as const, data: { range: { from: "2026-11-14", to: "2026-11-20" }, totals: c(50), previous: c(40), previousCovered: true } };
    const t = text(seo, ads);
    expect(t).toContain("Up 20% from €100 · 4 purchases");
    expect(t).toContain("Up 25% from 40");
    expect(t).toContain("No comparison: no ad data for the week before");
    // Good and bad are coloured for clicks, never for spend.
    expect(screen.getByText("Up 25%").className).toContain("text-success-ink");
    expect(screen.getByText("Up 20%").className).not.toMatch(/success|destructive/);
    expect(text({ ...seo, data: { ...seo.data, previous: undefined, previousCovered: false, dataFrom: "2026-11-01" } })).toContain("No comparison: Google data starts 1 November 2026");
    // Stored before the coverage flag: no comparison, no line.
    expect(text({ ...seo, data: { ...seo.data, previousCovered: undefined } })).not.toMatch(/Up |No comparison/);
  });

  it("lists what needs attention as text, with its urgency said and a link that names it", () => {
    const line = 'Campaign "<b>x</b>" spent 46.10 EUR with no purchases for 3 days to 2026-11-21 (purchases can still grow a little)';
    show([digest(brand([...old.slice(0, 2), { kind: "ads", key: "ads.read", data: [row("120.00")], alerts: [{ kind: "NO_PURCHASES", text: line, firstDay: "2026-11-21", lastDay: "2026-11-21" }], moreAlerts: 2 }]))]);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((i) => i.querySelector("p")!.textContent)).toEqual(["Urgent: 1 post is waiting for approval", "Urgent: 1 task is overdue", "Worth a look: 1 ad campaign spent without a purchase", "Worth a look: 2 more ad alerts"]);
    expect(items[2].textContent).toContain("<b>x</b>: €46 in 3 days");
    expect(items[2].querySelector("b")).toBeNull();
    expect(screen.getByRole("link", { name: "Review posts: 1 post is waiting for approval" }).getAttribute("href")).toBe("/calendar?cf_status=awaiting&view=list");
    expect(screen.getByRole("link", { name: "Open tasks: 1 task is overdue" }).getAttribute("href")).toBe("/tasks?view=overdue");
    expect(text({ kind: "ads", key: "ads.read", data: [row("120.00")] })).toContain("Nothing needs your attention.");
  });

  it("an older server's body: a false 'ROAS down 100%' never shows, and rupees stay rupees", () => {
    const t = text({ kind: "ads", key: "ads.read", data: [{ ...row("61838.00"), currency: "INR" }], alerts: [{ kind: "ROAS_DOWN", text: "ROAS down 100% on act_9: 0.00 on 2026-11-20 vs 3.10 the week before (purchases for 2026-11-20 can still grow a little)", firstDay: "2026-11-20", lastDay: "2026-11-20" }] });
    expect(t).toContain("Return on ads can’t be worked out");
    expect(t).not.toMatch(/100%|act_9/);
    expect(t).toContain("₹61,838");
    expect(t).toContain("Ad spend in INR is not converted to euros.");
  });

  it("Google Ads is its own figure beside Meta's, and Meta's is left out for a brand without a Meta account", () => {
    const both = text({ kind: "ads", key: "ads.read", data: [row("120.00")], google: [row("30.00", 2.47)] });
    expect(both).toContain("Ad spend, Meta€120");
    expect(both).toContain("Ad spend, Google€302.5 purchases");
    expect(text({ kind: "ads", key: "ads.read", data: null, google: [row("30.00")], hasMeta: false })).not.toContain("Meta");
  });

  it("net excl. VAT, with what is left out, and no revenue when it isn't known", () => {
    const t = text({ kind: "sales", key: "crm.read", data: [{ currency: "EUR", orders: 12, netExVat: "700.00", exVatFrom: "2026-11-18", exVatMissing: 2 }, { currency: "USD", orders: 1, netExVat: null, exVatFrom: "2026-11-23" }] });
    expect(t).toContain("Sales, without VAT€70013 orders");
    expect(t).toContain("Sales count from 18 November. 2 orders are left out of sales");
    expect(t).not.toContain("US$");
  });

  it("older weeks are closed with one line, and a button opens them", () => {
    const before = brand(old, { week: { from: "2026-11-09", to: "2026-11-15" } });
    show([digest(brand(old)), digest(before)]);
    const button = screen.getByRole("button", { name: /^9–15 November/ });
    expect(button.textContent).toBe("9–15 NovemberSales €840 + US$40");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getAllByText("Fix the footer")).toHaveLength(1);
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(button.getAttribute("aria-controls")!)!.textContent).toContain("Fix the footer");
  });

  it("the closed line holds only what the reader's sections do", () => {
    show([digest(brand(old)), digest(brand(old.slice(0, 1), { week: { from: "2026-11-09", to: "2026-11-15" } }))]);
    expect(screen.getByRole("button").textContent).toBe("9–15 November4 posts published");
  });

  it("two businesses: a card each, named on the older weeks too; a link about the other one switches to it first", async () => {
    const other = { brandId: "b2", brandName: "Atelier" };
    show([digest(brand(old), brand(old, other)), digest(brand(old, { ...other, week: { from: "2026-11-09", to: "2026-11-15" } }))]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Bois & Chiffons", "Atelier", "Atelier, 9–15 NovemberSales €840 + US$40"]);
    const [mine, theirs] = screen.getAllByRole("link", { name: /^Open tasks/ });
    mine.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(mine);
    expect(m.setActiveContext).not.toHaveBeenCalled();
    fireEvent.click(theirs);
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/tasks?view=overdue"));
    expect(m.setActiveContext).toHaveBeenCalledWith({ workspaceId: "w", brandId: "b2" });
  });

  it("no link to a page whose flag is off", () => {
    show([digest(brand(old))], []);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Review posts"]);
  });

  it("says when there is nothing yet or nothing left to see, and has its own title", () => {
    expect(show([]).textContent).toContain("first digest arrives on Monday");
    cleanup();
    expect(show([digest()]).textContent).toContain("Nothing you can still see in the newest week.");
    expect(navFor("/digest").title).toBe("Weekly digest");
  });
});
