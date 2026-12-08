import { existsSync } from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { authFile, type Role } from "./global-setup";
import { EDITABLE } from "@/components/workspace/release";
import { SHELL_COOKIE_BRAND, SHELL_COOKIE_WORKSPACE } from "@/shared";

/**
 * Calendar Phase 6 and the presets (2026-11-30): the Month view's collapsed Content workflow panel, the Agent stage and
 * Product filters, the stage on Month cards and the product on rows, Create with agents from a day and from a campaign,
 * /social's Create posts with AI, the wizard to the briefs review, the Pinterest publish panel, Approve on your own
 * draft, and fresh loads for hydration warnings. Owner only.
 * Needs E2E_PHASE6_BRAND=<workspaceId>/<brandId>, a business seeded with: posts at each stage (PLANNED included), a
 * campaign with posts, two variants of one Shopify product page (one post naming one of them), a Pinterest account
 * with no stored token (the server never calls Pinterest; this spec answers the board list and New board in the
 * browser) and a Pin awaiting approval. E2E_PHASE6_SIBLING=<variantId> (the variant no post names; its sibling is
 * named by E2E_PHASE6_SIBLING_POST=<post title>), E2E_PHASE6_CAMPAIGN=<campaign name>, E2E_PHASE6_PIN=<pin post id>,
 * E2E_PHASE6_OWN=<post id of a draft the owner wrote>. The wizard test starts one workflow (mock AI) and cancels it.
 * It reads the seed's own titles and dates (2026-12-10 "Le tabouret Oscar pour Noël", "Commode Lucie — à revoir", the
 * December month), so it fits that seed only: see the run notes. The India-midnight test answers the brand's zone read
 * with Asia/Kolkata in the browser, so it passes whatever zone the seeded brand has. Screenshots go to E2E_SHOT_DIR
 * (default e2e/screenshots/, git-ignored).
 */
test.setTimeout(240_000);
const SHOTS = process.env.E2E_SHOT_DIR ?? path.join(__dirname, "screenshots");
const pick = process.env.E2E_PHASE6_BRAND?.split("/");
test.skip(pick?.length !== 2, "Set E2E_PHASE6_BRAND=<workspaceId>/<brandId>.");
const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });

test.use({ storageState: authFile("owner") });
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([
    { name: SHELL_COOKIE_WORKSPACE, value: pick![0], url: baseURL! },
    { name: SHELL_COOKIE_BRAND, value: pick![1], url: baseURL! },
  ]);
});

/** Console errors, page errors and failed calls (4xx/5xx), printed at the end of each test. */
function watch(page: Page) {
  const out: string[] = [];
  page.on("pageerror", (e) => out.push(`pageerror: ${e.message.slice(0, 400)}`));
  page.on("console", (m) => m.type() === "error" && out.push(`console: ${m.text().slice(0, 600)}`));
  page.on("response", (r) => r.status() >= 400 && out.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`));
  return out;
}
const report = (name: string, out: string[]) => console.log(`ERRORS ${name}: ${out.length ? `\n  ${out.join("\n  ")}` : "none"}`);

const tab = (page: Page, name: "List" | "Month") => page.getByRole("tablist", { name: "Calendar view" }).getByRole("tab", { name, exact: true });
const strip = (page: Page) => page.getByRole("region", { name: "Content workflow" }).getByRole("button").first();
const monthLabel = (page: Page) => page.getByRole("heading", { level: 2, name: /^[A-Z][a-z]+ \d{4}$/ });
const days = (page: Page) => page.locator("button[data-day]");
/** A filter's select (its name starts `name`): in the toolbar on a wide List, else in the Filters popover (opened here if shut). */
async function showFilter(page: Page, name: RegExp) {
  const select = page.getByRole("button", { name });
  if (await select.isVisible()) return select;
  await page.getByRole("button", { name: /^Filters/ }).click();
  await expect(select).toBeVisible();
  return select;
}

async function calendar(page: Page, query = "") {
  await page.goto(`/calendar${query}`);
  await expect(page.getByRole("tablist", { name: "Calendar view" })).toBeVisible({ timeout: 60_000 });
}
async function toMonth(page: Page) {
  await tab(page, "Month").click();
  await expect(tab(page, "Month")).toHaveAttribute("aria-selected", "true");
  await expect(days(page).first()).toBeVisible();
  await expect(page.getByLabel("Loading calendar")).toHaveCount(0, { timeout: 30_000 });
}
async function toList(page: Page) {
  await tab(page, "List").click();
  await expect(tab(page, "List")).toHaveAttribute("aria-selected", "true");
}
async function nextMonth(page: Page) {
  const before = await monthLabel(page).innerText();
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(monthLabel(page)).not.toHaveText(before);
  await expect(page.getByLabel("Loading calendar")).toHaveCount(0, { timeout: 30_000 });
  await page.locator("[role=cell]").first().waitFor({ timeout: 30_000 });
}
/** The Month cards' top lines (the stage) and accessible names. */
async function cards(page: Page) {
  return page.locator('[role=cell] button[title]').evaluateAll((els) =>
    els.map((e) => ({ top: (e.querySelector<HTMLElement>("[data-card-stage]")?.innerText ?? "").trim(), about: e.getAttribute("title") ?? "" })),
  );
}
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (n: number) => new Date(Date.now() + n * 86_400_000);
const utcDay = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

for (const size of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }]) {
  test.describe(`Month panel at ${size.width}`, () => {
    test.use({ viewport: size });
    test("the Content workflow panel starts collapsed, the grid fills the page, and Month remembers it apart from List and /social", async ({ page }) => {
      const out = watch(page);
      await calendar(page);
      await toMonth(page);
      await expect(strip(page)).toHaveAttribute("aria-expanded", "false");
      const l = await page.evaluate(() => {
        const main = document.getElementById("content")!;
        const cell = document.querySelector<HTMLElement>("[role=cell]")!;
        return { cell: cell.offsetHeight, scroll: main.scrollHeight - main.clientHeight, weeks: document.querySelectorAll("[role=table] [role=rowgroup]:nth-of-type(2) [role=row]").length };
      });
      console.log(`${size.width}: ${await monthLabel(page).innerText()} cell ${l.cell}px, main scrolls ${l.scroll}px`);
      await shot(page, `p6-month-collapsed-${size.width}`);
      if (size.width === 1920) expect.soft(l.cell, "day cell at 1920").toBeGreaterThanOrEqual(85);
      expect.soft(l.scroll, "main area scroll").toBeLessThanOrEqual(0);
      // A 5-week month too.
      await nextMonth(page);
      const dec = await page.evaluate(() => {
        const main = document.getElementById("content")!;
        return { cell: document.querySelector<HTMLElement>("[role=cell]")!.offsetHeight, scroll: main.scrollHeight - main.clientHeight };
      });
      console.log(`${size.width}: ${await monthLabel(page).innerText()} cell ${dec.cell}px, main scrolls ${dec.scroll}px`);
      await shot(page, `p6-month-collapsed-${size.width}-dec`);
      expect.soft(dec.cell, "5-week day cell").toBeGreaterThanOrEqual(85);
      expect.soft(dec.scroll, "5-week main area scroll").toBeLessThanOrEqual(0);

      // Open it in Month: remembered after a reload.
      await strip(page).click();
      await expect(strip(page)).toHaveAttribute("aria-expanded", "true");
      await shot(page, `p6-month-open-${size.width}`);
      await page.reload();
      await expect(tab(page, "Month")).toHaveAttribute("aria-selected", "true", { timeout: 60_000 });
      await expect(strip(page)).toHaveAttribute("aria-expanded", "true");
      // List keeps its own (open by default); closing it there leaves Month open.
      await toList(page);
      await expect(strip(page)).toHaveAttribute("aria-expanded", "true");
      await strip(page).click();
      await expect(strip(page)).toHaveAttribute("aria-expanded", "false");
      await toMonth(page);
      await expect(strip(page)).toHaveAttribute("aria-expanded", "true");
      // /social shares List's choice (closed now).
      await page.goto("/social");
      await expect(strip(page)).toHaveAttribute("aria-expanded", "false", { timeout: 60_000 });
      // Put both back: List open, Month closed.
      await strip(page).click();
      await calendar(page);
      await toMonth(page);
      await strip(page).click();
      await expect(strip(page)).toHaveAttribute("aria-expanded", "false");
      report(`month panel ${size.width}`, out);
    });
  });
}

for (const size of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }]) test.describe(`filters and cards at ${size.width}`, () => {
  test.use({ viewport: size });
  const W = size.width;

  test("Agent stage: each option goes into the URL, survives a reload, and the cards show that stage", async ({ page }) => {
    const out = watch(page);
    await calendar(page);
    await toMonth(page);
    await nextMonth(page); // December: most seeded posts
    const SHORT: Record<string, string> = {
      planned: "Needs a brief", brief: "Needs a draft", check: "In quality check", awaiting: "Awaiting approval",
      approved: "Approved", scheduled: "Scheduled", published: "Published", attention: "Needs attention",
    };
    // A narrow cell's card (1440) shows the stage's tiny form.
    const TINY: Record<string, string> = {
      planned: "To brief", brief: "To draft", check: "Checking", awaiting: "To approve",
      approved: "Approved", scheduled: "Scheduled", published: "Published", attention: "Attention",
    };
    const all = await cards(page);
    console.log("DECEMBER CARDS:", JSON.stringify(all));
    for (const [value, short] of Object.entries(SHORT)) {
      await (await showFilter(page, /^Agent stage: /)).click();
      const menu = page.getByRole("menu", { name: "Agent stage" });
      await menu.locator(`[data-value="${value}"]`).click();
      await expect(page).toHaveURL(new RegExp(`cf_stage=${value}`));
      await expect(page.getByLabel("Loading calendar")).toHaveCount(0, { timeout: 30_000 });
      const shown = await cards(page);
      console.log(`STAGE ${value}: ${shown.length} cards: ${shown.map((c) => `[${c.top}] ${c.about}`).join(" | ")}`);
      for (const c of shown) expect.soft([short, TINY[value]], `card under cf_stage=${value}`).toContain(c.top);
      if (value === "planned") {
        await page.reload();
        await expect(page).toHaveURL(/cf_stage=planned/);
        await expect(page.getByRole("tablist", { name: "Calendar view" })).toBeVisible({ timeout: 60_000 });
        await expect(await showFilter(page, /^Agent stage: /)).toHaveAccessibleName(/^Agent stage: Planned, waiting for a brief$/);
        await shot(page, `p6-stage-planned-${W}`);
        // The month isn't in the URL: a reload shows this month again; step back to December.
        await expect(days(page).first()).toBeVisible();
        await nextMonth(page);
      }
    }
    await (await showFilter(page, /^Agent stage: /)).click();
    await page.getByRole("menu", { name: "Agent stage" }).locator('[data-value=""]').click();
    await expect(page).not.toHaveURL(/cf_stage=/);
    report("stage filter", out);
  });

  test("Product: the picker filters, the URL keeps it over a reload, a sibling variant matches, and Any product clears it", async ({ page }) => {
    const out = watch(page);
    const sibling = process.env.E2E_PHASE6_SIBLING;
    const siblingPost = process.env.E2E_PHASE6_SIBLING_POST;
    await calendar(page);
    await toList(page);
    await (await showFilter(page, /^Any product$/)).click();
    const dialog = page.getByRole("dialog", { name: "Show posts about these products" });
    await expect(dialog).toBeVisible();
    await shot(page, `p6-product-picker-${W}`);
    const names = (await dialog.locator("label").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    console.log("PICKER OPTIONS:", JSON.stringify(names));
    // Banc en chêne massif: the product most seeded posts name.
    await dialog.getByRole("searchbox").fill("Banc");
    await dialog.locator("label").filter({ hasText: "Banc en chêne massif" }).first().click();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL(/cf_product=/);
    await showFilter(page, /^Product: Banc en chêne massif$/);
    const main = page.getByRole("main");
    await page.waitForTimeout(2000);
    const listText = (await main.innerText()).replace(/\s+/g, " ");
    console.log("LIST (Banc):", listText.slice(0, 2500));
    expect.soft(listText).not.toContain("Table Margaux, prête pour les fêtes");
    await page.reload();
    await expect(page).toHaveURL(/cf_product=/);
    await expect(page.getByRole("tablist", { name: "Calendar view" })).toBeVisible({ timeout: 60_000 });
    await showFilter(page, /^Product: Banc en chêne massif$/);
    await shot(page, `p6-product-filter-list-${W}`);

    // A sibling variant: picking the variant no post names still shows the post naming its sibling.
    if (sibling && siblingPost) {
      await page.goto(`/calendar?cf_product=${sibling}`);
      await expect(page.getByRole("tablist", { name: "Calendar view" })).toBeVisible({ timeout: 60_000 });
      console.log("SIBLING BUTTON:", await (await showFilter(page, /^Product: /)).innerText());
      await expect.soft(page.getByRole("main").getByText(siblingPost).first(), "post naming the sibling variant").toBeVisible({ timeout: 30_000 });
      await expect.soft(page.getByRole("main").getByText("Tabouret XL en atelier"), "a different product page whose handle starts the same").toHaveCount(0);
      await toMonth(page);
      await nextMonth(page);
      const c = await cards(page);
      console.log("SIBLING MONTH CARDS:", JSON.stringify(c));
      expect.soft(c.some((x) => x.about.includes(siblingPost)), "sibling post on Month").toBe(true);
      await shot(page, `p6-product-sibling-month-${W}`);
      await toList(page);
    }
    // Any product clears it.
    await (await showFilter(page, /^Product: /)).click();
    await page.getByRole("dialog", { name: "Show posts about these products" }).getByRole("button", { name: "Any product" }).click();
    await expect(page).not.toHaveURL(/cf_product=/);
    await page.keyboard.press("Escape");
    await showFilter(page, /^Any product$/);
    report("product filter", out);
  });

  test("Month cards show the stage, with the product in the tooltip; list rows, the day popover and the agenda show product and hint", async ({ page }) => {
    const out = watch(page);
    await calendar(page);
    await toMonth(page);
    await nextMonth(page);
    const c = await cards(page);
    for (const x of c) console.log(`CARD [${x.top}] ${x.about}`);
    const planned = c.find((x) => x.about.startsWith("Le tabouret Oscar pour Noël") || x.about.includes("Le tabouret Oscar pour Noël"));
    expect.soft(["Needs a brief", "To brief"], "planned card's top line").toContain(planned?.top);
    expect.soft(planned?.about, "planned card's tooltip names the product").toContain("Tabouret Oscar");
    expect.soft(planned?.about, "planned card's tooltip has the hint").toContain("Waiting for a brief");
    const blocked = c.find((x) => x.about.includes("Commode Lucie — à revoir"));
    expect.soft(["Needs attention", "Attention"], "blocked card's top line").toContain(blocked?.top);
    // The stage on the top line: shown in full, cut short, or not there (a one-line card has no top line).
    const fit = await page.locator("[role=cell] button[title]").evaluateAll((els) =>
      els.map((b) => {
        // Whole: not cut by its own ellipsis, and inside the card's content box (a clipped label reports no overflow).
        const stage = b.querySelector<HTMLElement>("[data-card-stage]");
        if (!stage) return "no stage";
        const r = stage.getBoundingClientRect(), box = b.getBoundingClientRect(), pad = parseFloat(getComputedStyle(b).paddingRight);
        return stage.scrollWidth > stage.clientWidth || r.right > box.right - pad + 0.5 ? "cut" : "full";
      }),
    );
    console.log(`STAGE ON CARDS ${W}: ${JSON.stringify(fit)}`);
    expect.soft(fit.filter((f) => f !== "full"), "every Month card shows its stage in full").toEqual([]);
    await shot(page, `p6-month-cards-${W}`);
    // The day popover of Dec 10.
    // The day itself, not a card over it (a narrow cell's cards cover even its corner).
    await page.locator('button[data-day="2026-12-10"]').dispatchEvent("click");
    const pop = page.getByRole("dialog").filter({ hasText: /10 December|December 10|10 Dec/ });
    await expect(pop).toBeVisible();
    const popText = (await pop.innerText()).replace(/\s+/g, " ");
    console.log("POPOVER Dec 10:", popText);
    expect.soft(popText).toContain("Tabouret Oscar");
    expect.soft(popText).toContain("Waiting for a brief");
    await shot(page, `p6-day-popover-${W}`);
    await page.keyboard.press("Escape");
    // List rows.
    await toList(page);
    const row = page.getByRole("main").getByText("Le tabouret Oscar pour Noël").first();
    await expect(row).toBeVisible();
    const li = page.getByRole("main").locator("li").filter({ hasText: "Le tabouret Oscar pour Noël" }).first();
    const rowText = (await li.innerText()).replace(/\s+/g, " ");
    console.log("LIST ROW:", rowText);
    expect.soft(rowText).toContain("Tabouret Oscar");
    expect.soft(rowText).toContain("Waiting for a brief");
    await shot(page, `p6-list-rows-${W}`, true);
    report("cards", out);
  });
});

test.describe("cards on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("the agenda under the grid shows the product and the hint", async ({ page }) => {
    const out = watch(page);
    await calendar(page);
    await toMonth(page);
    await nextMonth(page);
    await page.locator('button[data-day="2026-12-10"]').click();
    const agenda = page.getByRole("region", { name: /on the chosen day/ });
    await expect(agenda).toBeVisible();
    const t = (await agenda.innerText()).replace(/\s+/g, " ");
    console.log("AGENDA Dec 10:", t);
    expect.soft(t).toContain("Tabouret Oscar");
    expect.soft(t).toContain("Waiting for a brief");
    await shot(page, "p6-agenda-390", true);
    report("agenda 390", out);
  });
});

for (const size of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }]) test.describe(`day presets at ${size.width}`, () => {
  test.use({ viewport: size });
  const W = size.width;

  test("Create with agents from a day: offered tomorrow to 60 days ahead only, and the wizard starts on that day", async ({ page }) => {
    const out = watch(page);
    await calendar(page);
    await toMonth(page);
    const offered = async (day: string) => {
      // Step to the day's month first.
      for (let i = 0; i < 4 && !(await page.locator(`button[data-day="${day}"]`).count()); i++) await nextMonth(page);
      const cell = page.locator(`button[data-day="${day}"]`);
      if (!(await cell.count())) return "not in grid";
      await cell.click({ position: { x: 4, y: 4 } });
      const pop = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Close this day" }) });
      await expect(pop).toBeVisible();
      const has = await pop.getByRole("button", { name: "Create with agents" }).count();
      return has ? "offered" : "not offered";
    };
    const results: Record<string, string> = {};
    const today = ymd(new Date());
    results[`today ${today}`] = await offered(today);
    await page.keyboard.press("Escape");
    const yesterday = ymd(addDays(-1));
    results[`yesterday ${yesterday}`] = await offered(yesterday);
    await page.keyboard.press("Escape");
    const tomorrow = ymd(addDays(1));
    results[`tomorrow ${tomorrow}`] = await offered(tomorrow);
    // Open the wizard from tomorrow: First day of the plan is that day.
    await page.getByRole("dialog").getByRole("button", { name: "Create with agents" }).click();
    const wizard = page.getByRole("dialog", { name: "Create with agents" });
    await expect(wizard).toBeVisible();
    for (let i = 0; i < 3; i++) await wizard.getByRole("button", { name: "Next" }).click();
    await expect(wizard.getByText(/Step 4 of 5/)).toBeVisible();
    const from = await wizard.getByLabel("First day of the plan").inputValue();
    console.log(`WIZARD from tomorrow: First day = ${from} (expected ${tomorrow}; UTC tomorrow ${utcDay(1)})`);
    expect.soft(from).toBe(tomorrow);
    await shot(page, `p6-wizard-from-day-${W}`);
    await wizard.getByRole("button", { name: /^(Cancel|Close)$/ }).first().click().catch(() => page.keyboard.press("Escape"));
    await expect(wizard).toBeHidden();
    // Far days.
    const d60 = ymd(addDays(60));
    const d61 = ymd(addDays(61));
    await calendar(page);
    await toMonth(page);
    results[`+60 ${d60}`] = await offered(d60);
    if (results[`+60 ${d60}`] === "offered") {
      await page.getByRole("dialog").getByRole("button", { name: "Create with agents" }).click();
      const w = page.getByRole("dialog", { name: "Create with agents" });
      for (let i = 0; i < 3; i++) await w.getByRole("button", { name: "Next" }).click();
      console.log(`WIZARD from +60: First day = ${await w.getByLabel("First day of the plan").inputValue()} (expected ${d60})`);
      await page.keyboard.press("Escape");
      await expect(w).toBeHidden();
    } else await page.keyboard.press("Escape");
    results[`+61 ${d61}`] = await offered(d61);
    await page.keyboard.press("Escape");
    console.log("DAY OFFERS:", JSON.stringify(results));
    expect.soft(results[`today ${today}`]).toBe("not offered");
    expect.soft(results[`yesterday ${yesterday}`]).toBe("not offered");
    expect.soft(results[`tomorrow ${tomorrow}`]).toBe("offered");
    expect.soft(results[`+60 ${d60}`]).toBe("offered");
    expect.soft(results[`+61 ${d61}`]).toBe("not offered");
    report("day presets", out);
  });

  test("a campaign-filtered calendar carries the campaign into the wizard, with × and a Campaign row on Start", async ({ page }) => {
    const out = watch(page);
    const name = process.env.E2E_PHASE6_CAMPAIGN ?? "Noël en bois";
    await calendar(page);
    await toList(page);
    // The Campaign filter (toolbar on a wide panel, else the Filters popover).
    const filtersBtn = page.getByRole("button", { name: /^Filters/ });
    if (await filtersBtn.isVisible()) await filtersBtn.click();
    await page.getByRole("button", { name: /^Campaign: / }).click();
    await page.getByRole("menu", { name: "Campaign" }).getByText(name, { exact: true }).click();
    await expect(page).toHaveURL(/cf_campaignId=/);
    console.log("URL with campaign:", page.url());
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Generate with agents" }).click();
    const wizard = page.getByRole("dialog", { name: "Create with agents" });
    await expect(wizard).toBeVisible();
    await expect(wizard.getByText("For the campaign")).toBeVisible();
    await expect(wizard.getByText(name, { exact: true }).first()).toBeVisible();
    await expect(wizard.getByRole("button", { name: `Don't plan for ${name}` })).toBeVisible();
    await shot(page, `p6-wizard-campaign-${W}`);
    for (let i = 0; i < 4; i++) await wizard.getByRole("button", { name: "Next" }).click();
    await expect(wizard.getByText(/Step 5 of 5/)).toBeVisible();
    const summary = (await wizard.locator("dl").innerText()).replace(/\s+/g, " ");
    console.log("START SUMMARY:", summary);
    expect.soft(summary).toContain(`Campaign ${name}`);
    await shot(page, `p6-wizard-campaign-start-${W}`);
    // × drops it: no Campaign row any more.
    await wizard.getByRole("button", { name: `Don't plan for ${name}` }).click();
    await expect(wizard.getByText("For the campaign")).toHaveCount(0);
    expect.soft((await wizard.locator("dl").innerText()).includes("Campaign")).toBe(false);
    await page.keyboard.press("Escape");
    report("campaign preset", out);
  });
});

for (const size of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`/social at ${size.width}`, () => {
    test.use({ viewport: size });
    test("Create posts with AI on Meta, Instagram, Pinterest and Threads only, opening the wizard on that channel", async ({ page }) => {
      const out = watch(page);
      await page.goto("/social");
      const pills = page.getByRole("button", { name: /^Create posts with AI for / });
      await expect(pills.first()).toBeVisible({ timeout: 60_000 });
      const labels = await pills.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!.replace("Create posts with AI for ", "")));
      console.log(`SOCIAL PILLS ${size.width}:`, JSON.stringify(labels));
      await shot(page, `p6-social-${size.width}`, true);
      for (const no of ["LinkedIn", "X", "YouTube"]) expect.soft(labels.some((l) => l === no || l.startsWith(`${no} `)), `no pill on ${no}`).toBe(false);
      expect.soft(labels.length, "four rows").toBe(4);
      for (const label of labels) {
        await page.getByRole("button", { name: `Create posts with AI for ${label}` }).click();
        const wizard = page.getByRole("dialog", { name: "Create with agents" });
        await expect(wizard).toBeVisible();
        await expect(wizard.getByText(/Step 1 of 5/)).toBeVisible();
        await expect(wizard.getByRole("checkbox").first()).toBeVisible({ timeout: 30_000 });
        const ticked = await wizard.locator("label").filter({ has: page.locator("input[type=checkbox]:checked") }).allInnerTexts();
        console.log(`  ${label}: ticked ${JSON.stringify(ticked.map((t) => t.replace(/\s+/g, " ").trim()))}`);
        if (label === labels[0]) await shot(page, `p6-social-wizard-${size.width}`);
        await page.keyboard.press("Escape");
        await expect(wizard).toBeHidden();
      }
      report(`social ${size.width}`, out);
    });
  });
}

for (const size of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`wizard at ${size.width}`, () => {
    test.use({ viewport: size });
    test("Create with agents: every step; on desktop Start to the plan review, approve, the briefs review, then cancel", async ({ page }) => {
      const out = watch(page);
      await calendar(page);
      const open = page.getByRole("button", { name: /^(Generate with agents|Create with agents)$/ }).first();
      await expect(open).toBeVisible({ timeout: 60_000 });
      await open.click();
      const wizard = page.getByRole("dialog", { name: "Create with agents" });
      await expect(wizard.getByText(/Step 1 of 5/)).toBeVisible();
      await expect(wizard.getByRole("checkbox").first()).toBeVisible({ timeout: 30_000 });
      if (!(await wizard.getByRole("checkbox", { checked: true }).count())) {
        const boxes = wizard.getByRole("checkbox");
        for (let i = 0; i < (await boxes.count()); i++) if (await boxes.nth(i).isEnabled()) { await boxes.nth(i).check(); break; }
      }
      await shot(page, `p6-wizard-1-${size.width}`);
      await wizard.getByRole("button", { name: "Next" }).click();
      await expect(wizard.getByText(/Step 2 of 5/)).toBeVisible();
      await shot(page, `p6-wizard-2-${size.width}`);
      await wizard.getByRole("button", { name: "Next" }).click();
      await expect(wizard.getByText(/Step 3 of 5/)).toBeVisible();
      // No ideas left (earlier runs planned them): Scout stays chosen.
      if (await wizard.getByRole("radio", { name: /^Use ideas you have/ }).isEnabled()) await wizard.getByText("Use ideas you have").click();
      // Only shortlisted ideas start ticked; a business with none left (an earlier run planned them) ticks a new one.
      if ((await wizard.getByRole("radio", { name: /^Use ideas you have/ }).isChecked()) && !(await wizard.getByRole("list").getByRole("checkbox", { checked: true }).count())) await wizard.getByRole("list").getByRole("checkbox").first().check();
      await shot(page, `p6-wizard-3-${size.width}`);
      await wizard.getByRole("button", { name: "Next" }).click();
      await expect(wizard.getByText(/Step 4 of 5/)).toBeVisible();
      await wizard.getByRole("combobox").selectOption("1");
      await shot(page, `p6-wizard-4-${size.width}`);
      await wizard.getByRole("button", { name: "Next" }).click();
      await expect(wizard.getByText(/Step 5 of 5/)).toBeVisible();
      await shot(page, `p6-wizard-5-${size.width}`);
      const sideways = await wizard.evaluate((d) => d.scrollWidth > d.clientWidth);
      expect.soft(sideways, "wizard scrolls sideways").toBe(false);
      // Started once, at 1440: the other sizes walk the steps only.
      if (size.width !== 1440) {
        await page.keyboard.press("Escape");
        report(`wizard ${size.width}`, out);
        return;
      }
      await wizard.getByRole("button", { name: /^Start planning/ }).click();
      const ask = page.getByRole("dialog", { name: "Which languages should agents write in?" });
      await ask.waitFor({ timeout: 10_000 }).then(() => ask.getByRole("button", { name: "Save and run" }).click(), () => undefined);
      await expect(wizard.getByRole("status").filter({ hasText: "Plan ready for your review" })).toBeVisible({ timeout: 180_000 });
      await shot(page, "p6-wizard-review-plan-1440");
      await wizard.getByRole("button", { name: /^Approve the plan/ }).click();
      await expect(wizard.getByRole("status").filter({ hasText: "Briefs ready for your review" })).toBeVisible({ timeout: 180_000 });
      await shot(page, "p6-wizard-review-briefs-1440");
      await wizard.getByRole("button", { name: "Cancel workflow" }).click();
      await wizard.getByRole("button", { name: "Cancel workflow" }).click();
      await expect(wizard.getByRole("status").filter({ hasText: "Cancelled" })).toBeVisible({ timeout: 30_000 });
      report(`wizard ${size.width}`, out);
    });
  });
}

test.describe("publish and approve at 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Pinterest publish panel: boards, New board and the reasons Publish is off (board list answered in the browser)", async ({ page }) => {
    const pin = process.env.E2E_PHASE6_PIN;
    test.skip(!pin, "Set E2E_PHASE6_PIN");
    const out = watch(page);
    let created = 0;
    let served: { id: string; name: string }[] = [{ id: "b1", name: "Salon" }, { id: "b2", name: "Chambre" }];
    // The post view's boards come from Pinterest through the server: answer them here, so nothing reaches Pinterest.
    await page.route(new RegExp(`/content/${pin}(\\?.*)?$`), async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const res = await route.fetch();
      const body = await res.json();
      if (body && typeof body === "object" && "boards" in body) {
        for (const k of Object.keys(body.boards)) body.boards[k] = served;
      }
      return route.fulfill({ response: res, json: body });
    });
    await page.route(/\/pinterest\/boards$/, (route) => {
      created++;
      const data = route.request().postDataJSON() as { name: string };
      return route.fulfill({ status: 201, json: { id: `new-${created}`, name: data.name } });
    });
    await page.goto(`/calendar?post=${pin}`);
    const panel = page.getByRole("region", { name: "Approval and publishing" });
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(3000);
    console.log("PANEL (awaiting):", (await panel.innerText()).replace(/\s+/g, " ").slice(0, 2500));
    await shot(page, "p6-pin-awaiting-1440", true);
    // The publish form shows once the Pin is approved: approve it (an agent wrote it; it has no date, so nothing is booked).
    // In a peek the Approve button sits in the peek's footer, outside the panel.
    const approve = page.getByRole("button", { name: /^Approve v\d+$/ });
    if ((await approve.count()) && (await approve.isEnabled())) {
      await approve.click();
      await expect(panel.getByText(/is approved\. Choose where and when it goes out/)).toBeVisible({ timeout: 30_000 });
    }
    const board = panel.getByLabel("Board", { exact: true });
    await expect(board.or(panel.getByText("This account has no boards yet. Create one below."))).toBeVisible({ timeout: 30_000 });
    const why = page.locator("#publish-why");
    const publish = page.getByRole("button", { name: /^(Publish|Schedule|Confirm)/ }).last();
    console.log("PANEL (approved):", (await panel.innerText()).replace(/\s+/g, " ").slice(0, 2500));
    console.log("BOARD OPTIONS:", JSON.stringify(await board.locator("option").allInnerTexts()), "chosen:", JSON.stringify(await board.inputValue()));
    console.log("PUBLISH WHY (boards listed):", (await why.count()) ? await why.innerText() : "none", "| publish button:", await publish.innerText(), (await publish.isDisabled()) ? "off" : "on");
    await shot(page, "p6-pin-publish-form-1440", true);
    // Pick a board: the next reason is the image.
    if ((await board.locator("option").count()) > 0) {
      await board.selectOption({ label: "Chambre" });
      console.log("PUBLISH WHY (board chosen):", (await why.count()) ? await why.innerText() : "none");
    }
    // An image link that isn't https: its reason.
    const image = panel.getByLabel(/^Image/).first();
    if (await image.count()) {
      await image.fill("http://example.com/a.jpg");
      console.log("PUBLISH WHY (http image):", (await why.count()) ? await why.innerText() : "none");
      await image.fill("https://example.com/a.jpg");
      console.log("PUBLISH WHY (https image):", (await why.count()) ? await why.innerText() : "none", "| publish:", (await publish.isDisabled()) ? "off" : "on");
      // Schedule without a time.
      await panel.getByText("Schedule", { exact: true }).click();
      console.log("PUBLISH WHY (schedule, no time):", (await why.count()) ? await why.innerText() : "none");
      await shot(page, "p6-pin-schedule-reason-1440", true);
      await panel.getByText("Now", { exact: true }).click();
      await image.fill("");
    }
    // An account with no boards: the reason, then New board makes one (answered here), lists and chooses it.
    served = [];
    await page.reload();
    await expect(panel.getByText("This account has no boards yet. Create one below.")).toBeVisible({ timeout: 60_000 });
    console.log("PUBLISH WHY (no boards):", (await why.count()) ? await why.innerText() : "none");
    await shot(page, "p6-pin-no-boards-1440", true);
    await panel.getByRole("button", { name: "New board" }).click();
    await panel.getByLabel(/new board name/i).fill("Entrée e2e");
    await shot(page, "p6-pin-new-board-1440", true);
    await panel.getByRole("button", { name: "Create board" }).click();
    await expect(board).toBeVisible({ timeout: 10_000 });
    console.log("AFTER NEW BOARD: options", JSON.stringify(await board.locator("option").allInnerTexts()), "chosen", JSON.stringify(await board.inputValue()), "requests", created, "| why:", (await why.count()) ? await why.innerText() : "none");
    expect.soft(created, "New board sent once (to the browser stand-in)").toBe(1);
    await expect.soft(board).toHaveValue("new-1");
    await shot(page, "p6-pin-board-made-1440", true);
    report("pin panel", out);
  });

  test("Approve on your own draft is off, with the reason", async ({ page }) => {
    const own = process.env.E2E_PHASE6_OWN;
    test.skip(!own, "Set E2E_PHASE6_OWN");
    const out = watch(page);
    await page.goto(`/calendar?post=${own}`);
    const panel = page.getByRole("region", { name: "Approval and publishing" });
    await expect(panel).toBeVisible({ timeout: 60_000 });
    await expect(panel.getByText(/^You wrote this draft, so someone else has to approve it\.?$/)).toBeVisible({ timeout: 30_000 });
    // In a peek the actions sit in its footer, outside the panel.
    const approve = page.getByRole("button", { name: /^Approve( v\d+| anyway)$/ });
    const states = await approve.evaluateAll((els) => els.map((e) => `${e.textContent?.trim()}: ${(e as HTMLButtonElement).disabled ? "off" : "on"}`));
    console.log("APPROVE BUTTONS:", JSON.stringify(states));
    for (let i = 0; i < (await approve.count()); i++) await expect.soft(approve.nth(i)).toBeDisabled();
    await shot(page, "p6-own-draft-approve-1440", true);
    report("own draft", out);
  });
});

test.describe("hydration", () => {
  /** Hydration warnings among a load's console errors. */
  const hydrationOf = (out: string[]) => out.filter((e) => /hydrat|did not match|didn't match|mismatch/i.test(e));
  /** One fresh load in a new context (no client cache): the hydration warnings it printed, logged in full. */
  async function freshLoad(browser: Browser, baseURL: string, o: { role: Role; width: number; url: string; stored?: boolean }) {
    const phone = o.width < 640;
    const context = await browser.newContext({ storageState: authFile(o.role), viewport: { width: o.width, height: phone ? 844 : 900 }, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    await context.addCookies([
      { name: SHELL_COOKIE_WORKSPACE, value: pick![0], url: baseURL },
      { name: SHELL_COOKIE_BRAND, value: pick![1], url: baseURL },
    ]);
    if (o.stored) {
      // The remembered choices a returning person has: Month view, both panels open, the assistant collapsed.
      await context.addInitScript(() => {
        try {
          localStorage.setItem("cal.view.v1", "month");
          localStorage.setItem("agent-strip.collapsed.v1", "1");
          localStorage.setItem("agent-strip.collapsed.v1.compact", "0");
        } catch {}
      });
    }
    const page = await context.newPage();
    const out = watch(page);
    await page.goto(o.url);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    await page.waitForTimeout(1500);
    await context.close();
    const hyd = hydrationOf(out);
    console.log(`${o.role} ${o.width} ${o.url}: ${out.length} errors${hyd.length ? ` (HYDRATION)\n${hyd.join("\n")}` : ""}${out.length && !hyd.length ? `: ${out.join(" | ").slice(0, 300)}` : ""}`);
    return hyd;
  }

  for (const pass of ["default", "stored"] as const) {
    test(`fresh loads of /calendar, /social, /connections and the Overview, 5 each (${pass} storage)`, async ({ browser, baseURL }) => {
      for (const url of ["/calendar", "/social", "/connections", "/"]) {
        for (let i = 0; i < 5; i++) {
          expect(await freshLoad(browser, baseURL!, { role: "owner", width: 1440, url, stored: pass === "stored" }), `${url} #${i + 1}`).toEqual([]);
        }
      }
    });
  }

  // The full-page editor of the first post the owner may edit, as each role, at both sizes.
  for (const role of ["owner", "approver"] as const) {
    test(`fresh loads of /calendar/<id>/edit at 1440 and 390 (${role})`, async ({ browser, baseURL, request }) => {
      test.skip(!existsSync(authFile(role)), `No ${role} session (set E2E_${role.toUpperCase()}_EMAIL and _PASSWORD; see e2e/README.md).`);
      const res = await request.get(`/api/v1/workspaces/${pick![0]}/brands/${pick![1]}/content`);
      expect(res.ok(), "GET /content").toBe(true);
      const post = ((await res.json()) as { items: { id: string; status: string }[] }).items.find((i) => EDITABLE.includes(i.status));
      expect(post, "a post the owner may edit").toBeTruthy();
      const url = `/calendar/${post!.id}/edit`;
      for (const width of [1440, 390]) {
        for (let i = 0; i < 2; i++) {
          expect(await freshLoad(browser, baseURL!, { role, width, url }), `${role} ${width} ${url} #${i + 1}`).toEqual([]);
        }
      }
    });
  }
});

test.describe("day presets just after local midnight east of UTC", () => {
  // 00:30 in India on Dec 1 is still Nov 30 in UTC: the person's today is Dec 1, the server's "tomorrow" is Dec 1 too.
  // "Today" follows the brand's zone, not the browser's, so the brand is pinned to India here too: the brand's zone
  // read is answered in the browser (nothing is written), whatever zone the seeded brand has.
  test.use({ viewport: { width: 1440, height: 900 }, timezoneId: "Asia/Kolkata" });
  test("today's cell does not offer Create with agents", async ({ page }) => {
    await page.route(`**/api/v1/workspaces/${pick![0]}/brands/${pick![1]}/time-zone`, (route) =>
      route.request().method() === "GET" ? route.fulfill({ json: { timeZone: "Asia/Kolkata", timeZoneSet: true } }) : route.fallback(),
    );
    await page.clock.install({ time: new Date("2026-11-30T19:00:00Z") });
    await calendar(page);
    await toMonth(page);
    const today = "2026-12-01";
    await page.locator(`button[data-day="${today}"]`).click({ position: { x: 4, y: 4 } });
    const pop = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Close this day" }) });
    await expect(pop).toBeVisible();
    const offered = await pop.getByRole("button", { name: "Create with agents" }).count();
    console.log(`LOCAL TODAY ${today} (aria-current: ${await page.locator(`button[data-day="${today}"]`).getAttribute("aria-current")}): Create with agents ${offered ? "offered" : "not offered"}`);
    await shot(page, "p6-day-preset-ist-midnight");
    expect.soft(offered, "Create with agents on the person's today").toBe(0);
  });
});
