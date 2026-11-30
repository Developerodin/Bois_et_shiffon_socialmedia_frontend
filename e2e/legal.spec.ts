import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * The public legal pages (/privacy, /terms, /data-deletion) signed out: they load without a redirect to /login, show
 * the sections the Meta and Google app reviews ask for, and log no console error. Read-only; no account needed.
 * Screenshots go to E2E_SHOT_DIR (default e2e/screenshots/, git-ignored).
 */
const SHOTS = process.env.E2E_SHOT_DIR ?? path.join(__dirname, "screenshots");

test.use({ storageState: { cookies: [], origins: [] } });

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

async function open(page: Page, url: string) {
  const res = await page.goto(url);
  expect(res?.status(), `${url} status`).toBe(200);
  expect(new URL(page.url()).pathname).toBe(url);
}

const link = (page: Page, name: string | RegExp) => page.getByRole("link", { name });

test("/privacy: every section, customer-record retention, and the YouTube and Google user data links", async ({ page }) => {
  const errors = watch(page);
  await open(page, "/privacy");
  for (const h of ["What we collect", "How we use it", "YouTube and Google user data", "Sharing", "Retention and deletion", "Security", "Your rights", "Changes"]) {
    await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible();
  }
  await expect(page.getByText(/Customer records: the customers, companies, notes/)).toBeVisible();
  // The retention list: messages 13 months, customers / deals / quotes 24 months.
  await expect(page.getByText("Customer messages are deleted 13 months after they were sent.")).toBeVisible();
  await expect(page.getByText(/Customers, with their notes, conversations and deals, are deleted 24 months/)).toBeVisible();
  await expect(page.getByText(/Deals and companies no longer linked to a customer are deleted 24 months/)).toBeVisible();
  await expect(page.getByText(/quotes have their personal details removed 24 months/)).toBeVisible();
  const yt = [
    ["YouTube Terms of Service", "https://www.youtube.com/t/terms"],
    ["Google Privacy Policy", "https://policies.google.com/privacy"],
    ["Google Account permissions page", "https://myaccount.google.com/permissions"],
    ["Google API Services User Data Policy", "https://developers.google.com/terms/api-services-user-data-policy"],
  ] as const;
  for (const [name, href] of yt) {
    const a = link(page, name);
    await expect(a).toHaveAttribute("href", href);
    await expect(a).toHaveAttribute("rel", /noopener/);
  }
  await expect(page.getByText(/Limited Use requirements/)).toBeVisible();
  await expect(link(page, "data deletion")).toHaveAttribute("href", "/data-deletion");
  await page.screenshot({ path: path.join(SHOTS, "legal-privacy.png"), fullPage: true });
  expect(errors, "console errors on /privacy").toEqual([]);
});

test("/terms: its sections and the YouTube terms link", async ({ page }) => {
  const errors = watch(page);
  await open(page, "/terms");
  for (const h of ["Accounts", "Your content", "Connected platforms", "AI drafts", "Acceptable use", "Availability and liability", "Ending use", "Contact"]) {
    await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible();
  }
  await expect(page.getByText(/Pinterest, Reddit, YouTube, Shopify, AskCart or Google services/)).toBeVisible();
  await expect(link(page, "YouTube Terms of Service")).toHaveAttribute("href", "https://www.youtube.com/t/terms");
  await page.screenshot({ path: path.join(SHOTS, "legal-terms.png"), fullPage: true });
  expect(errors, "console errors on /terms").toEqual([]);
});

test("/data-deletion: disconnect, delete everything, customer records and Google permissions", async ({ page }) => {
  const errors = watch(page);
  await open(page, "/data-deletion");
  for (const h of ["Disconnect a connected account", "Delete everything"]) {
    await expect(page.getByRole("heading", { name: h, exact: true })).toBeVisible();
  }
  await expect(page.getByText(/customer records about you \(contact details, notes, conversations, deals and quotes\)/)).toBeVisible();
  await expect(link(page, "Google Account permissions page")).toHaveAttribute("href", "https://myaccount.google.com/permissions");
  await page.screenshot({ path: path.join(SHOTS, "legal-data-deletion.png"), fullPage: true });
  expect(errors, "console errors on /data-deletion").toEqual([]);
});

test("the legal pages fit a 390 px phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of ["/privacy", "/terms", "/data-deletion"]) {
    await open(page, url);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${url} scrolls sideways`).toBeLessThanOrEqual(0);
  }
  await page.goto("/privacy");
  await page.screenshot({ path: path.join(SHOTS, "legal-privacy-390.png"), fullPage: true });
});
