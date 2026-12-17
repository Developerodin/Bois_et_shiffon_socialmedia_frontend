import { expect as baseExpect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";
import { requireThrowawayPort, throwawayPort } from "./support/port-guard";

/**
 * Settings on the shared frame (settings redesign, Phases 1a, 1b and 6): every tab at seven sizes (and the 838×900 probe
 * for the Members table), the shared pill strip on Settings, Performance and CRM, the read-only user, the unsaved guard on a tab
 * switch, and the tab cache. It only reads: nothing is saved (a picked time zone or language is left unsaved).
 * Run against the throwaway apps on 3900/3901 (fresh database, migrated, seeded, then the server repo's
 * `scripts/settings-fixture.ts`), with `-c playwright.t2.config.ts`, `PLAYWRIGHT_BASE_URL=http://localhost:3900`,
 * `E2E_ROLES=owner,viewer,readonly` (and `E2E_TIME_BASE` for the time specs run beside it), and `WEB_FEATURES` including
 * `crm` and `data` on the web app. Another port: set `E2E_THROWAWAY_PORT` too (e.g. 3961 with PLAYWRIGHT_BASE_URL on it).
 */
test.setTimeout(180_000);
const expect = baseExpect.configure({ timeout: 30_000 });
requireThrowawayPort(throwawayPort());

/** 640×400 stands in for 1280×800 at 200% zoom: Playwright can't press the browser's zoom, and the page lays out the same. */
const SIZES: [number, number][] = [[1722, 900], [1440, 900], [1280, 800], [1024, 768], [768, 1024], [390, 844], [640, 400]];
const TABS = ["roles", "invitations", "languages", "timezone", "account"] as const;
/** Phase 1b's tabs, at the same sizes plus a 790 px tab (838×900: no docked assistant, board = viewport − 48). */
const TABS_1B = ["members", "project", "connections"] as const;
const SIZES_1B: [number, number][] = [...SIZES, [838, 900]];
/** Members is a table where the tab is ≥ 768 px (@3xl/settings), cards below: 1280 (680 px tab), 768 and 390. */
const MEMBERS_TABLE = new Set([1722, 1440, 1024, 838]);
/** Tab label and a line its loaded data shows, for the tab cache check. */
const CACHED: Record<string, { label: string; marker: string }> = {
  invitations: { label: "Invitations", marker: "lea.moreau@example.com" },
  languages: { label: "Languages", marker: "" },
  members: { label: "Members", marker: "claire.dupont@example.com" },
  project: { label: "Project access", marker: "Marc Leroy" },
  connections: { label: "Connections", marker: "@boisetchiffons" },
};
/** The fixture's ACTIVE Instagram account, as the OAuth callback names it in `?connected=`. */
const CONNECTED = "@boisetchiffons";
/** The Time cards sit side by side only where the tab is ≥ 896 px and the viewport is xl (time-layout.spec.ts). */
const TWO_COLUMNS = new Set([1722]);
/** The page's own tab strip (PillTabs), not any other tablist on the page. */
const STRIP = '[role="tablist"]:has(> [id^="settings-tab-"], > [id^="performance-tab-"], > [id^="crm-tab-"])';
/** Disclosure buttons by their text: they show or hide text and change nothing. */
/** Role cards' "Show details" (Phase 3): opens the permissions and holders, changes nothing. */
const DISCLOSURES: string[] = ["Show details"];
const INVITATIONS_INTRO = "People you've asked to join the workspace or one of its projects.";

/** Waits until nothing in the page shows a loading skeleton. */
async function settled(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

async function openTab(page: Page, tab: string, path = "/settings") {
  await page.goto(`${path}?tab=${tab}`);
  await expect(page.locator(`#settings-panel-${tab}`)).toBeVisible();
  await settled(page);
}

type Box = { left: number; right: number; top: number; bottom: number };

/** The strip, its chosen tab, and the fade state against where the strip really overflows. */
function stripState(page: Page) {
  return page.evaluate((selector) => {
    const r = (el: Element): Box => {
      const b = el.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    };
    const strip = document.querySelector(selector) as HTMLElement;
    const chosen = strip.querySelector('[role="tab"][aria-selected="true"]')!;
    return {
      strip: r(strip),
      chosen: r(chosen),
      overflowStart: strip.scrollLeft > 0.5,
      overflowEnd: strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 0.5,
      fadeStart: strip.dataset.fadeStart === "true",
      fadeEnd: strip.dataset.fadeEnd === "true",
      vw: document.documentElement.clientWidth,
    };
  }, STRIP);
}

async function expectChosenTabInView(page: Page) {
  const s = await stripState(page);
  expect(s.chosen.left).toBeGreaterThanOrEqual(s.strip.left - 0.5);
  expect(s.chosen.right).toBeLessThanOrEqual(s.strip.right + 0.5);
  expect(s.chosen.left).toBeGreaterThanOrEqual(0);
  expect(s.chosen.right).toBeLessThanOrEqual(s.vw);
  // The fade shows on an edge exactly when more tabs lie past it (the observer reports after a frame or two).
  await expect.poll(async () => {
    const t = await stripState(page);
    return [t.fadeStart === t.overflowStart, t.fadeEnd === t.overflowEnd];
  }).toEqual([true, true]);
}

/** No sideways scroll, every card of the tab inside the board, each card's heading id there; returns the measures. */
async function expectFramed(page: Page, tab: string) {
  const m = await page.evaluate((tab) => {
    const r = (el: Element | null) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
    };
    const content = document.getElementById("content")!;
    const panel = document.getElementById(`settings-panel-${tab}`)!;
    const sections = [...panel.querySelectorAll("section[aria-labelledby]")];
    return {
      board: r(content.firstElementChild)!,
      sections: sections.map((s) => ({ id: s.getAttribute("aria-labelledby")!, box: r(s)!, heading: !!document.getElementById(s.getAttribute("aria-labelledby")!) })),
      overflow: { content: content.scrollWidth - content.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth },
      zone: r(document.querySelector('section[aria-labelledby="time-zone-h"]')),
      schedule: r(document.querySelector('section[aria-labelledby="posting-schedule-h"]')),
    };
  }, tab);
  // No sideways scroll, every card inside the board, and each card's heading id there.
  expect(m.overflow.content, `${tab} content overflow`).toBeLessThanOrEqual(0);
  expect(m.overflow.doc, `${tab} page overflow`).toBeLessThanOrEqual(0);
  expect(m.sections.length, `${tab} has cards`).toBeGreaterThan(0);
  for (const s of m.sections) {
    expect(s.heading, `${s.id} exists`).toBe(true);
    expect(s.box.left, `${s.id} left`).toBeGreaterThanOrEqual(m.board.left - 0.5);
    expect(s.box.right, `${s.id} right`).toBeLessThanOrEqual(m.board.right + 0.5);
  }
  return m;
}

/** Every control shown in `root` whole: inside it, inside its own table cell or card value, and its words not cut. */
async function expectNoClippedControl(page: Page, root: string, what: string) {
  const bad = await page.evaluate((root) => {
    const host = document.querySelector(root)!;
    const edge = host.getBoundingClientRect();
    return [...host.querySelectorAll<HTMLElement>("button, select, textarea, a[href], input:not([type=radio])")].flatMap((el) => {
      const b = el.getBoundingClientRect();
      // Not shown (the table's twin of a card), for screen readers only, or in a strip that scrolls sideways by design.
      if (!el.checkVisibility() || b.width <= 1 || el.closest("fieldset.overflow-x-auto, [role=tablist]")) return [];
      const cell = el.closest("td, dd")?.getBoundingClientRect() ?? edge;
      const out = b.left < Math.max(edge.left, cell.left) - 1 || b.right > Math.min(edge.right, cell.right) + 1;
      const cut = el.tagName === "BUTTON" && el.scrollWidth > el.clientWidth + 1;
      return out || cut ? [`${el.getAttribute("aria-label") ?? el.textContent} (${Math.round(b.left)}–${Math.round(b.right)} in ${Math.round(cell.left)}–${Math.round(cell.right)})`] : [];
    });
  }, root);
  expect(bad, `${what}: clipped controls`).toEqual([]);
}

test.describe("owner", () => {
  test.use({ storageState: authFile("owner"), timezoneId: "Europe/Paris", locale: "en-GB" });

  for (const [w, h] of SIZES) {
    test(`Roles, Invitations, Languages and Time at ${w}×${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      for (const tab of TABS) {
        await openTab(page, tab);
        const m = await expectFramed(page, tab);
        await expectNoClippedControl(page, `#settings-panel-${tab}`, tab);
        await expectChosenTabInView(page);
        if (tab === "invitations") {
          await expect(page.locator("#invitations-h")).toBeVisible();
          await expect(page.getByText(INVITATIONS_INTRO)).toBeVisible();
          // Invite stays on the title line.
          const [title, invite] = await Promise.all([
            page.locator("#invitations-h").boundingBox(),
            page.locator("#settings-panel-invitations").getByRole("button", { name: "Invite" }).boundingBox(),
          ]);
          expect(Math.abs(title!.y + title!.height / 2 - (invite!.y + invite!.height / 2))).toBeLessThanOrEqual(8);
        }
        if (tab === "roles") await expect(page.locator("#roles-h")).toBeVisible();
        if (tab === "languages") await expect(page.locator("#languages-h")).toBeVisible();
        if (tab === "timezone") {
          if (TWO_COLUMNS.has(w)) {
            expect(Math.abs(m.zone!.top - m.schedule!.top)).toBeLessThanOrEqual(1);
            expect(m.schedule!.left).toBeGreaterThan(m.zone!.right);
          } else {
            expect(m.schedule!.top).toBeGreaterThan(m.zone!.bottom);
          }
        }
      }
    });
  }

  for (const [w, h] of SIZES_1B) {
    test(`Members, Project access and Connections at ${w}×${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      for (const tab of TABS_1B) {
        await openTab(page, tab);
        await expectFramed(page, tab);
        await expectNoClippedControl(page, `#settings-panel-${tab}`, tab);
        await expectChosenTabInView(page);
        await expect(page.locator(`#${tab}-h`)).toBeVisible();
      }
      // Members: a table from a 768 px tab, cards below it; never both.
      await openTab(page, "members");
      const panel = page.locator("#settings-panel-members");
      const table = panel.locator("table");
      const cards = panel.locator("ul").filter({ hasText: "claire.dupont@example.com" });
      if (MEMBERS_TABLE.has(w)) {
        await expect(table).toBeVisible();
        await expect(cards).toBeHidden();
        const t = await table.evaluate((el) => {
          const wrap = el.parentElement!;
          // Each row's action buttons (crown, bin) on one line: one distinct top per row.
          const lines = [...el.querySelectorAll("tbody tr")].map((tr) => new Set([...tr.lastElementChild!.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().top))).size);
          return { scroll: wrap.scrollWidth - wrap.clientWidth, lines };
        });
        expect(t.scroll, "the table's wrapper scrolls sideways").toBeLessThanOrEqual(0);
        expect(t.lines.every((n) => n <= 1), `action buttons on one line: ${t.lines}`).toBe(true);
      } else {
        await expect(table).toBeHidden();
        await expect(cards).toBeVisible();
      }
    });
  }

  test("the OAuth return shows the ok notice on Settings and on /connections, and goes back to /connections when Connect started there", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const okNotice = page.getByRole("status").filter({ hasText: `Connected ${CONNECTED}.` });

    await page.goto(`/settings?tab=connections&connected=${encodeURIComponent(CONNECTED)}`);
    await expect(okNotice).toBeVisible();
    await expect(okNotice).toContainText("Agents can now use this account for this brand.");
    // The one-time params are dropped, so a refresh doesn't replay the message.
    await expect(page).not.toHaveURL(/connected=/);

    await page.goto(`/connections?connected=${encodeURIComponent(CONNECTED)}`);
    await expect(okNotice).toBeVisible();

    // Connect pressed on /connections: the callback lands on Settings and goes back there with the result.
    await page.evaluate(() => window.sessionStorage.setItem("connect-return", "/connections"));
    await page.goto(`/settings?tab=connections&connected=${encodeURIComponent(CONNECTED)}`);
    // /connections then drops the one-time ?connected= itself, so match the path only (the query may already be gone).
    await expect(page).toHaveURL(/\/connections(\?|$)/);
    await expect(okNotice).toBeVisible();
  });

  test("a confirm closed without acting puts focus back on the button that opened it", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const cases: [string, string, "Cancel" | "Escape"][] = [
      ["members", "Remove Claire Dupont", "Cancel"],
      ["members", "Make Claire Dupont the primary owner", "Escape"],
      ["project", "Remove Marc Leroy from this project", "Cancel"],
      ["connections", `Disconnect ${CONNECTED}`, "Escape"],
      ["invitations", "Revoke the invitation to lea.moreau@example.com", "Cancel"],
      ["roles", "Delete Content lead", "Escape"],
    ];
    for (const [tab, name, how] of cases) {
      await openTab(page, tab);
      const opener = page.locator(`#settings-panel-${tab}`).getByRole("button", { name, exact: true }).filter({ visible: true }).first();
      await opener.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      if (how === "Escape") await page.keyboard.press("Escape");
      else await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toBeHidden();
      await expect(opener, `${tab}: ${name} after ${how}`).toBeFocused();
    }
  });

  for (const [w, h] of [[1440, 900], [390, 844], [640, 400]] as const) {
    test(`the role drawer at ${w}×${h}: whole on screen, Tab stays in it, Escape closes it and focus returns`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await openTab(page, "roles");
      const opener = page.getByRole("button", { name: "Edit Content lead" });
      await opener.focus();
      await page.keyboard.press("Enter");
      const drawer = page.getByRole("dialog", { name: "Edit Content lead" });
      await expect(drawer.getByRole("checkbox").first()).toBeVisible();
      await expectNoClippedControl(page, '[role="dialog"]', "role drawer");
      const box = (await drawer.getByRole("button", { name: "Save changes" }).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(h);
      expect(await drawer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      // Backwards past the first control lands on the last one, then forwards again: never on the page behind.
      for (const key of ["Shift+Tab", "Shift+Tab", "Tab", "Tab", "Tab"]) {
        await page.keyboard.press(key);
        expect(await drawer.evaluate((el) => el.contains(document.activeElement)), `${key} stays in the drawer`).toBe(true);
      }
      // Unsaved: Escape asks first, and Keep editing goes back to where the focus was.
      const name = drawer.getByLabel("Name", { exact: true });
      await name.fill("Content lead 2");
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "Discard your changes to this role?" }).getByRole("button", { name: "Keep editing" }).click();
      await expect(name).toBeFocused();
      await name.fill("Content lead");
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
      await expect(opener).toBeFocused();
    });
  }

  for (const [w, h] of [[390, 844], [1440, 900]] as const) {
    for (const page_ of ["/performance?tab=website", "/crm"]) {
      test(`${page_} strip at ${w}×${h}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.goto(page_);
        const strip = page.locator(STRIP);
        await expect(strip.getByRole("tab", { selected: true })).toBeVisible();
        await settled(page);
        await expectChosenTabInView(page);
        // The last tab, picked from the keyboard: it scrolls into view and takes the focus.
        await strip.getByRole("tab", { selected: true }).press("End");
        const last = strip.getByRole("tab").last();
        await expect(last).toHaveAttribute("aria-selected", "true");
        await expect(last).toBeFocused();
        await expectChosenTabInView(page);
      });
    }
  }

  test("a tab switch with an unsaved time zone asks first; Keep editing stays on Time", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTab(page, "timezone");
    const box = page.getByRole("combobox", { name: "Find a time zone" });
    await box.fill("Tokyo");
    await expect(page.getByRole("option", { name: /Tokyo/ }).first()).toBeVisible();
    await box.press("ArrowDown");
    await box.press("Enter");
    await expect(page.getByRole("region", { name: "Business time zone" }).getByText("Unsaved change")).toBeVisible();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: "Discard unsaved changes?" }));
    const timeShows = async () => {
      await expect(page).toHaveURL(/[?&]tab=timezone\b/);
      await expect(page.getByRole("tab", { name: "Time & scheduling" })).toHaveAttribute("aria-selected", "true");
      await expect(page.locator("#settings-panel-timezone")).toBeVisible();
    };

    // A click on another tab.
    await page.getByRole("tab", { name: "Members" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog).toBeHidden();
    await timeShows();

    // An arrow key on the strip.
    await page.getByRole("tab", { name: "Time & scheduling" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog).toBeHidden();
    await timeShows();
  });

  test("a tab switch with an unsaved language asks first; untouched, or picked back, it doesn't", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const post = page.getByLabel("Post language");
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: "Discard unsaved changes?" }));
    const bar = page.getByRole("region", { name: "Unsaved changes" });
    const leaves = async () => {
      await page.getByRole("tab", { name: "Members" }).click();
      await expect(page.locator("#settings-panel-members")).toBeVisible();
      await expect(dialog).toBeHidden();
    };

    // Untouched (the fixture's business never chose: the default pair shows, and can be saved).
    await openTab(page, "languages");
    await expect(page.getByRole("button", { name: "Save languages" })).toBeEnabled();
    await expect(bar).toBeHidden();
    await leaves();

    // Changed: it asks, and Keep editing stays with the choice.
    await openTab(page, "languages");
    const before = await post.inputValue();
    const other = before === "fr" ? "en" : "fr";
    await post.selectOption(other);
    await expect(bar).toBeVisible();
    await page.getByRole("tab", { name: "Members" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/[?&]tab=languages\b/);
    await expect(post).toHaveValue(other);

    // Picked back: nothing to lose.
    await post.selectOption(before);
    await expect(bar).toBeHidden();
    await expect(page.locator("#settings-panel-languages").getByRole("button", { name: "Cancel" })).toHaveCount(0);
    await leaves();
  });

  for (const tab of Object.keys(CACHED)) {
    test(`switching back to ${tab} shows its last data with no skeleton`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openTab(page, tab);
      // Armed before the switch: any skeleton in this tab's panel, however brief, is counted.
      await page.evaluate((tab) => {
        const w = window as unknown as { skeletons: number };
        w.skeletons = 0;
        new MutationObserver(() => {
          if (document.querySelector(`#settings-panel-${tab} [aria-busy="true"]`)) w.skeletons++;
        }).observe(document.body, { subtree: true, childList: true, attributes: true });
      }, tab);
      await page.getByRole("tab", { name: "Time & scheduling" }).click();
      await expect(page.locator("#settings-panel-timezone")).toBeVisible();
      await settled(page);
      await page.getByRole("tab", { name: CACHED[tab].label, exact: true }).click();
      await expect(page.locator(`#${tab}-h`)).toBeVisible();
      if (tab === "languages") await expect(page.locator("#settings-panel-languages select").first()).toBeVisible();
      else await expect(page.locator(`#settings-panel-${tab}`).getByText(CACHED[tab].marker).filter({ visible: true }).first()).toBeVisible();
      // Long enough for the quiet refresh to land.
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => (window as unknown as { skeletons: number }).skeletons)).toBe(0);
    });
  }
});

test.describe("read-only user", () => {
  test.use({ storageState: authFile("readonly"), timezoneId: "Europe/Paris", locale: "en-GB" });

  test("sees the tabs, no Invitations, and no enabled edit control in the 1a and 1b tabs", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTab(page, "roles");
    for (const name of ["Project access", "Members", "Roles", "Connections", "Languages", "Time & scheduling"]) {
      await expect(page.getByRole("tab", { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("tab", { name: "Invitations" })).toHaveCount(0);

    for (const tab of ["roles", "languages", "timezone", ...TABS_1B]) {
      await openTab(page, tab);
      await expect(page.locator(`#settings-panel-${tab} section[aria-labelledby]`).first()).toBeVisible();
      // Only the named disclosure buttons, which open text and change nothing, may stay enabled, and the list filters (search boxes and filter menus), which change only what is shown.
      await settled(page);
      let enabled = page
        .locator(`#settings-panel-${tab}`)
        .locator("button:enabled:not([data-filter]), select:enabled, input:enabled:not([type='search']), textarea:enabled");
      for (const name of DISCLOSURES) enabled = enabled.filter({ hasNotText: name });
      await expect(enabled, `${tab}: enabled edit controls`).toHaveCount(0);
    }
    await openTab(page, "roles");
    await expect(page.getByText("Ask someone who manages roles to change these.")).toBeVisible();
    // Languages and Time & scheduling show their values as text: no control left, not even a disabled one.
    const controls = (tab: string) => page.locator(`#settings-panel-${tab}`).locator("button, select, input, textarea, fieldset");
    await openTab(page, "languages");
    await expect(page.getByText("Team working language: ")).toBeVisible();
    await expect(page.getByText("Ask someone who edits the business context to change these.")).toBeVisible();
    await expect(controls("languages")).toHaveCount(0);
    await openTab(page, "timezone");
    await expect(page.getByText("When the Planner dates the posts it plans.")).toBeVisible();
    await expect(controls("timezone")).toHaveCount(0);
    await expect(page.getByText("Ask someone who edits the business context or manages campaigns to change these.")).toBeVisible();
    await openTab(page, "connections");
    await expect(page.getByText("Ask someone who manages connections to connect or disconnect accounts.")).toBeVisible();
    // Shopify and the ad providers are only for people who manage connections: not listed for anyone else, though the
    // fixture has two Shopify stores.
    const connections = page.locator("#settings-panel-connections");
    await expect(connections.getByRole("heading", { name: "Social" })).toBeVisible();
    await expect(connections).not.toContainText(/Shopify|Meta Ads|Google Ads|Commerce/);
  });
});
