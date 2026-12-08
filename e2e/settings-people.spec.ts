import { expect as baseExpect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";
import { requireThrowawayPort, throwawayPort } from "./support/port-guard";

/**
 * Settings Phase 2 (Members, Invitations): the list tools and Resend. It writes (an invitation and its resend), so run
 * it on the throwaway stack only (same setup as settings-layout.spec.ts, with the server's settings fixture).
 */
test.setTimeout(120_000);
const expect = baseExpect.configure({ timeout: 30_000 });
requireThrowawayPort(throwawayPort());

async function openTab(page: Page, tab: string) {
  await page.goto(`/settings?tab=${tab}`);
  await expect(page.locator(`#settings-panel-${tab}`)).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

test.describe("owner", () => {
  test.use({ storageState: authFile("owner"), timezoneId: "Europe/Paris", locale: "en-GB" });

  test("Members: search narrows the list, Clear filters brings it back, and the primary owner shows a badge, not a select", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTab(page, "members");
    const panel = page.locator("#settings-panel-members");
    const count = panel.getByRole("status").filter({ hasText: /members$/ });
    const all = (await count.textContent())!;
    await panel.getByRole("searchbox", { name: "Search members by name or email" }).fill("claire");
    await expect(count).toHaveText(/^1 of \d+ members$/);
    await expect(panel.locator("table").getByText("claire.dupont@example.com")).toBeVisible();
    await panel.getByRole("button", { name: "Clear filters" }).click();
    await expect(count).toHaveText(all);
    // The owner signed in is the primary owner here (badge, no select); a second Owner's row has a select.
    await expect(panel.locator("table").getByText("Primary owner")).toBeVisible();
    await expect(panel.locator("table").getByText("Joined", { exact: false }).first()).toBeVisible();
  });

  test("Invitations: pills with counts, then Resend: a new link, the old one refused, the old row Replaced", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTab(page, "invitations");
    const panel = page.locator("#settings-panel-invitations");
    const pills = panel.getByRole("group", { name: "Show invitations" });
    await expect(pills.getByText(/^All \(\d+\)$/)).toBeVisible();
    const replacedBefore = Number((await pills.getByText(/^Replaced \(\d+\)$/).textContent())!.match(/\d+/)![0]);

    // A new invitation, so its first link is known.
    const email = `resend-${Date.now()}@example.com`;
    await panel.getByRole("button", { name: "Invite" }).click();
    const invite = page.getByRole("dialog");
    await invite.getByLabel("Email").fill(email);
    await invite.getByRole("button", { name: "Send invitation" }).click();
    const firstLink = await invite.getByRole("textbox", { name: "Invite link" }).inputValue();
    await invite.getByRole("button", { name: "Done" }).click();

    await panel.getByRole("searchbox", { name: "Search invitations by email" }).fill(email);
    // The last rows stay up while the search loads: wait for the one row.
    const rows = panel.locator("table tbody tr");
    await expect(rows).toHaveCount(1);
    await panel.getByRole("button", { name: `Resend the invitation to ${email}` }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "Resend" }).click();
    const result = page.getByRole("dialog", { name: "Invitation resent" });
    const secondLink = await result.getByRole("textbox", { name: "Invite link" }).inputValue();
    expect(secondLink).not.toBe(firstLink);
    await result.getByRole("button", { name: "Done" }).click();

    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: "Replaced" }).getByText("Replaced", { exact: true })).toBeVisible();
    await expect(rows.filter({ hasText: "Pending" })).toHaveCount(1);
    await panel.getByRole("searchbox", { name: "Search invitations by email" }).fill("");
    await expect(pills.getByText(`Replaced (${replacedBefore + 1})`)).toBeVisible();

    // The old link no longer opens an invitation; the new one does.
    await page.goto(new URL(firstLink).pathname);
    await expect(page.getByText("Invitation not valid")).toBeVisible();
    await page.goto(new URL(secondLink).pathname);
    await expect(page.getByText(/^Join /)).toBeVisible();
  });
});
