import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";
import { SHELL_COOKIE_BRAND, SHELL_COOKIE_WORKSPACE } from "@/shared";

/**
 * The content workflow from the calendar, desktop only, as the owner. It writes: each test starts a workflow.
 * - "Create with agents" (the toolbar's "Generate with agents", or "Plan posts" on an empty calendar): the five steps,
 *   Start planning with shortlisted ideas, then the dialog follows the workflow to the plan review (REVIEW_PLAN).
 * - "Write the briefs" in the agent strip, when posts wait for a brief: the workflow starts at the Brief writer and
 *   stops at the briefs review (REVIEW_BRIEFS).
 * - "Plan posts" on an empty calendar opens the same five steps (E2E_EMPTY_BRAND=<workspaceId>/<brandId>, a business
 *   with no posts; skipped when unset). Nothing is started.
 * Needs a worker (`npm run worker:dev` in the server repo) to run the agents; without OPENAI_API_KEY the mock provider
 * answers. Each test cancels its workflow at the end, so nothing is published: the Planner's posts are cancelled, while
 * the posts given to the Brief writer keep their new briefs (BRIEF_READY), so the second test needs fresh PLANNED posts
 * on each run. E2E_WORKFLOW_BRAND=<workspaceId>/<brandId> picks the business (shortlisted ideas and PLANNED posts);
 * unset, the owner's current business is used. Screenshots go to E2E_SHOT_DIR (default e2e/screenshots/, git-ignored).
 */
const SHOTS = process.env.E2E_SHOT_DIR ?? path.join(__dirname, "screenshots");

test.setTimeout(240_000);
test.use({ storageState: authFile("owner"), viewport: { width: 1440, height: 900 } });

const brandOf = (title: string) => (title.startsWith("Plan posts") ? process.env.E2E_EMPTY_BRAND : process.env.E2E_WORKFLOW_BRAND)?.split("/");
test.beforeEach(async ({ context, baseURL }, info) => {
  const pick = brandOf(info.title);
  if (pick?.length !== 2) return;
  await context.addCookies([
    { name: SHELL_COOKIE_WORKSPACE, value: pick[0]!, url: baseURL! },
    { name: SHELL_COOKIE_BRAND, value: pick[1]!, url: baseURL! },
  ]);
});

async function calendar(page: Page) {
  await page.goto("/calendar");
  expect(new URL(page.url()).pathname, "signed in").toBe("/calendar");
}

// The first agent start for a business asks for its languages once; keep the defaults.
async function languages(page: Page) {
  const ask = page.getByRole("dialog", { name: "Which languages should agents write in?" });
  await ask.waitFor({ timeout: 10_000 }).then(() => ask.getByRole("button", { name: "Save and run" }).click(), () => undefined);
}

async function cancel(dialog: ReturnType<Page["getByRole"]>) {
  await dialog.getByRole("button", { name: "Cancel workflow" }).click();
  await dialog.getByRole("button", { name: "Cancel workflow" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Workflow cancelled" })).toBeVisible({ timeout: 30_000 });
}

test("Create with agents: five steps, then the plan waits for review", async ({ page }) => {
  await calendar(page);
  const open = page.getByRole("button", { name: /^(Generate with agents|Plan posts|Create with agents)$/ }).first();
  await expect(open).toBeVisible({ timeout: 60_000 });
  await open.click();
  const dialog = page.getByRole("dialog", { name: "Create with agents" });
  await expect(dialog.getByText(/Step 1 of 5/)).toBeVisible();

  // 1. Destinations: at least one ticked (the connected ones, or tick the first that can be).
  await expect(dialog.getByText("Where should the posts go?", { exact: false })).toBeVisible({ timeout: 30_000 });
  const boxes = dialog.getByRole("checkbox");
  if (!(await dialog.getByRole("checkbox", { checked: true }).count())) {
    const n = await boxes.count();
    for (let i = 0; i < n; i++) if (await boxes.nth(i).isEnabled()) { await boxes.nth(i).check(); break; }
  }
  await dialog.getByRole("button", { name: "Next" }).click();
  // 2. Products: brand posts.
  await expect(dialog.getByText(/Step 2 of 5/)).toBeVisible();
  await dialog.getByRole("button", { name: "Next" }).click();
  // 3. Ideas: the shortlisted ones.
  await expect(dialog.getByText(/Step 3 of 5/)).toBeVisible();
  await dialog.getByText("Use ideas you have").click();
  await expect(dialog.getByRole("checkbox", { checked: true }).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Next" }).click();
  // 4. Schedule: defaults; one post per destination keeps it small.
  await expect(dialog.getByText(/Step 4 of 5/)).toBeVisible();
  await dialog.getByRole("combobox").selectOption("1");
  await dialog.getByRole("button", { name: "Next" }).click();
  // 5. Start.
  await expect(dialog.getByText(/Step 5 of 5/)).toBeVisible();
  await expect(dialog.getByText("Brand posts, no product")).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, "workflow-start.png") });
  await dialog.getByRole("button", { name: /^Start planning/ }).click();
  await languages(page);

  // The steps hand over to the workflow itself; closing it would only hide it.
  await expect(dialog.getByRole("button", { name: /^(Continue in background|Review later)$/ })).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("status").filter({ hasText: "Waiting for your approval" })).toBeVisible({ timeout: 180_000 });
  await expect(dialog.getByText(/posts? planned\. Review the plan before Brief writer starts\./)).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Approve the plan \(\d+ posts?\)$/ })).toBeEnabled();
  await page.screenshot({ path: path.join(SHOTS, "workflow-review-plan.png") });
  await cancel(dialog);
});

test("Write the briefs: posts waiting for a brief go to the Brief writer, then the briefs wait for review", async ({ page }) => {
  await calendar(page);
  const write = page.getByRole("button", { name: /^Write the briefs/ });
  await expect(write, "the strip offers Write the briefs (posts PLANNED without a workflow)").toBeVisible({ timeout: 60_000 });
  await write.click();
  await languages(page);
  const dialog = page.getByRole("dialog", { name: "Create with agents" });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("status").filter({ hasText: "Waiting for your approval" })).toBeVisible({ timeout: 180_000 });
  await expect(dialog.getByText(/briefs? written\. Review them before Creator starts\./)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Approve the briefs" })).toBeEnabled();
  await page.screenshot({ path: path.join(SHOTS, "workflow-review-briefs.png") });
  await cancel(dialog);
});

test("Plan posts on an empty calendar opens the same five steps", async ({ page }) => {
  test.skip(brandOf("Plan posts")?.length !== 2, "set E2E_EMPTY_BRAND to a business with no posts");
  await calendar(page);
  await expect(page.getByText("Nothing planned yet.", { exact: false })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Plan posts" }).click();
  const dialog = page.getByRole("dialog", { name: "Create with agents" });
  await expect(dialog.getByText(/Step 1 of 5/)).toBeVisible();
  await expect(dialog.getByText("Where should the posts go?", { exact: false })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: path.join(SHOTS, "workflow-plan-posts.png") });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
