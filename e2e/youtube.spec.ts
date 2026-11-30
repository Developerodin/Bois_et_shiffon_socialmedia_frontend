import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * YouTube on the web (2026-11-30 run, apps on 3500/3501, throwaway DB sma_e2e_1130): Connections, the Channels row,
 * the YouTube calendar, New post's YouTube form and its checks, the server's refusals, and a YouTube post's summary and
 * publish panel. No Google OAuth, no upload to YouTube, Publish never pressed. Clip uploads go to the local fake S3 only.
 * Reuses the owner session in e2e/.auth/owner.json.
 */
const SHOTS = path.resolve(__dirname, "..", "..", "screenshots");
const CLIPS = process.env.YT_CLIP_DIR ?? "";
// The test database's business and a Studio reel of it: E2E_YT_BRAND=<workspaceId>/<brandId>, E2E_YT_REEL=<reel id>.
const [WS, BRAND] = (process.env.E2E_YT_BRAND ?? "").split("/");
const REEL = process.env.E2E_YT_REEL ?? "";
test.skip(!WS || !BRAND || !REEL, "Set E2E_YT_BRAND=<workspaceId>/<brandId> and E2E_YT_REEL=<reel id>.");
const API = `/api/v1/workspaces/${WS}/brands/${BRAND}`;
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `yt-${name}.png`), fullPage: true });

test.use({ storageState: path.join(__dirname, ".auth", "owner.json"), viewport: { width: 1440, height: 900 } });

// The saved session has no brand cookie, so the shell opens the first business; pick Bois & Chiffons (cookie only, this context only).
/** The Origin the Server's CSRF check expects: this run's web app. */
let ORIGIN = "";
test.beforeEach(async ({ page, baseURL }) => {
  ORIGIN = new URL(baseURL!).origin;
  const r = await page.request.post("/api/v1/me/context", { data: { workspaceId: WS, brandId: BRAND }, headers: { Origin: ORIGIN } });
  expect(r.status()).toBe(200);
});

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  return errors;
}

test("Connections: a YouTube card with its purpose line and Connect", async ({ page }) => {
  await page.goto("/connections");
  const purpose = page.getByText("Upload approved Shorts and videos to your YouTube channel. Asks only to upload and to see your channel.");
  await expect(purpose).toBeVisible({ timeout: 20_000 });
  const card = page.locator("section, li, article, div").filter({ has: purpose }).filter({ has: page.getByRole("button") }).last();
  console.log("YOUTUBE CARD:", (await card.innerText()).replace(/\s+/g, " "));
  const connect = card.getByRole("button", { name: /connect/i }).first();
  await expect(connect).toBeVisible();
  console.log("CONNECT enabled:", await connect.isEnabled());
  await card.scrollIntoViewIfNeeded();
  await shot(page, "connections");
});

test("Channels: the YouTube row opens the YouTube calendar with its header and mark", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/social");
  const blurb = page.getByText("Shorts and videos", { exact: true });
  await expect(blurb).toBeVisible({ timeout: 20_000 });
  const row = page.locator("li, a, article, tr, div").filter({ has: blurb }).filter({ hasText: "YouTube" }).last();
  const rowItem = page.locator("li").filter({ has: blurb });
  if (await rowItem.count()) console.log("ROW LI:", (await rowItem.first().innerText()).replace(/\s+/g, " "));
  await blurb.scrollIntoViewIfNeeded();
  console.log("YOUTUBE ROW:", (await row.innerText()).replace(/\s+/g, " "));
  await shot(page, "social");
  const link = row.locator("a").first();
  const href = (await link.count()) ? await link.getAttribute("href") : null;
  console.log("ROW HREF:", href);
  if (href) await link.click();
  else await row.click();
  await page.waitForURL(/\/calendar\?.*cf_channel=YOUTUBE_VIDEO/, { timeout: 20_000 });
  await page.waitForTimeout(5000);
  const headings = await page.getByRole("heading").allInnerTexts();
  console.log("HEADINGS:", JSON.stringify(headings));
  await shot(page, "calendar");
  // The header's title is the channel calendar's h2 (channel-calendar-header.tsx), with its mark and its connection badge.
  const title = page.getByRole("heading", { level: 2, name: "YouTube calendar" });
  await expect(title).toBeVisible({ timeout: 20_000 });
  const header = page.locator("div").filter({ has: title }).first();
  await expect(header.locator("svg").first()).toBeVisible();
  await expect(header.getByText("Connected", { exact: true })).toBeVisible();
  console.log("HEADER:", (await header.innerText()).replace(/\s+/g, " "));
  console.log("CONSOLE ERRORS (calendar):", JSON.stringify(errors));
});

test("New post → YouTube: the form, its client checks and an upload to local storage", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/calendar?cf_channel=YOUTUBE_VIDEO");
  await page.getByRole("button", { name: "New post", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /New YouTube post/ })).toBeVisible();
  console.log("DIALOG TEXT:", (await dialog.innerText()).replace(/\s+/g, " "));
  const reelTab = dialog.getByRole("radio", { name: "Studio reel" });
  console.log("Studio reel tab shown:", await reelTab.count());
  await expect(dialog.getByText(/MP4 or MOV, up to 2 GB and 60 minutes/)).toBeVisible();
  const rights = dialog.getByRole("checkbox", { name: /I have the rights to post this video/ });
  await expect(rights).not.toBeChecked();
  await expect(dialog.getByRole("button", { name: "Choose a video" })).toBeDisabled();
  await expect(dialog.getByLabel("Title")).toBeVisible();
  await expect(dialog.getByLabel("Description")).toBeVisible();
  await expect(dialog.getByLabel("Who can watch it")).toHaveValue("public");
  const kids = dialog.getByRole("radio", { name: /made for kids/ });
  await expect(kids).toHaveCount(2);
  for (const r of await kids.all()) await expect(r).not.toBeChecked();
  await expect(dialog.getByLabel(/Tags/)).toBeVisible();
  await expect(dialog.getByText("Choose the video: a Studio reel or a video you upload.")).toBeVisible();
  await shot(page, "new-post-empty");

  // Client checks, in the order the shared youtubeProblem reports them (a video first).
  if (CLIPS) {
    await rights.check();
    const chooser = page.waitForEvent("filechooser");
    await dialog.getByRole("button", { name: "Choose a video" }).click();
    await (await chooser).setFiles(path.join(CLIPS, "yt-vertical.mp4"));
    await expect(dialog.getByText("Goes out as a Short (vertical, 3 minutes or less).")).toBeVisible({ timeout: 30_000 });
    await expect(dialog.getByText(/#Shorts is added if it isn.t there/)).toBeVisible();
    await shot(page, "new-post-short");
    const problem = (t: string) => expect(dialog.getByText(t, { exact: true })).toBeVisible();
    await problem("Give the video a title.");
    await dialog.getByLabel("Title").fill("a".repeat(101));
    await expect(dialog.getByText("101/100")).toBeVisible();
    await problem("The title takes 100 characters at most.");
    await dialog.getByLabel("Title").fill("Oak <care>");
    await problem("YouTube doesn't accept < or > in the title or description.");
    await dialog.getByLabel("Title").fill("Oak care");
    await problem("Write the video's description.");
    await dialog.getByLabel("Description").fill("Oil it > twice");
    await problem("YouTube doesn't accept < or > in the title or description.");
    await dialog.getByLabel("Description").fill("Oil it twice a year.");
    await problem("Say whether the video is made for kids (YouTube requires it).");
    await shot(page, "new-post-kids-unanswered");
    const create = dialog.getByRole("button", { name: /^(Create|Add|Save|Send)/ }).last();
    console.log("SUBMIT button:", await create.innerText(), "enabled:", await create.isEnabled());
    await dialog.getByRole("radio", { name: "No, it's not made for kids" }).check();
    await dialog.getByLabel(/Tags/).fill("oak, furniture care");
    await shot(page, "new-post-ready");
    console.log("SUBMIT enabled once valid:", await create.isEnabled());
    // Change video → a wide clip is a normal video.
    await dialog.getByRole("button", { name: "Change video" }).click();
    await rights.check();
    const chooser2 = page.waitForEvent("filechooser");
    await dialog.getByRole("button", { name: "Choose a video" }).click();
    await (await chooser2).setFiles(path.join(CLIPS, "yt-wide.mp4"));
    await expect(dialog.getByText("Goes out as a normal video.")).toBeVisible({ timeout: 30_000 });
    await shot(page, "new-post-video");
  }
  // Close without creating.
  await page.keyboard.press("Escape");
  console.log("CONSOLE ERRORS (new post):", JSON.stringify(errors));
});

test("Server refuses bad YouTube posts with a message", async ({ page }) => {
  await page.goto("/calendar?cf_channel=YOUTUBE_VIDEO");
  const good = { channel: "YOUTUBE_VIDEO", title: "ok", description: "d", privacy: "public", madeForKids: false, tags: [], source: { kind: "reel", id: REEL } };
  const cases: [string, Record<string, unknown>][] = [
    ["title 101", { ...good, title: "a".repeat(101) }],
    ["< in title", { ...good, title: "a <b>" }],
    ["> in description", { ...good, description: "x > y" }],
    ["kids unanswered", (({ madeForKids: _k, ...r }) => r)(good)],
    ["kids null", { ...good, madeForKids: null }],
    ["no video", (({ source: _s, ...r }) => r)(good)],
    ["unknown upload", { ...good, source: { kind: "upload", id: "nope" } }],
  ];
  for (const [name, body] of cases) {
    const res = await page.request.post(`${API}/content`, { data: body, headers: { Origin: ORIGIN } });
    const j = await res.json();
    console.log(`REFUSE ${name}: ${res.status()} ${j.detail}`);
    expect(res.status()).toBeGreaterThanOrEqual(400);
    // Said in plain words, never Zod's own ("Invalid input: expected boolean, received undefined").
    expect(j.detail).not.toMatch(/Invalid input|expected .*, received/);
    if (name.startsWith("kids")) expect(j.detail).toBe("Say whether the video is made for kids (YouTube requires it).");
    if (name === "no video") expect(j.detail).toBe("Choose the video: a Studio reel or a video you upload.");
  }
});

test("A YouTube post: its summary and the publish panel (Publish never pressed)", async ({ page }) => {
  const errors = watch(page);
  await page.goto("/calendar?cf_channel=YOUTUBE_VIDEO");
  const res = await page.request.post(`${API}/content`, {
    headers: { Origin: ORIGIN },
    data: { channel: "YOUTUBE_VIDEO", title: "YT e2e oak care Short", description: "How to oil an oak table.", privacy: "unlisted", madeForKids: false, tags: ["oak", "furniture care"], source: { kind: "reel", id: REEL }, requestId: "6f1c2d1e-1130-4a7b-9b1e-0000000000a1" },
  });
  console.log("CREATE:", res.status(), await res.text());
  expect([200, 201]).toContain(res.status());
  const { id } = (await res.json()) as { id: string };
  await page.goto(`/calendar?cf_channel=YOUTUBE_VIDEO&post=${id}`);
  await page.waitForTimeout(4000);
  console.log("URL:", page.url());
  const summary = page.getByText("YT e2e oak care Short").first();
  await expect(summary).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Short · Unlisted \(anyone with the link\) · Not made for kids/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Tags: oak, furniture care")).toBeVisible();
  await shot(page, "post-view");
  const approve = page.getByRole("button", { name: /^Approve v\d/ });
  // The owner wrote this post: while someone else can approve, Approve is off and the panel says why (approveRefusal).
  if ((await approve.count()) && !(await approve.isEnabled())) console.log("APPROVE OFF:", await page.getByText("You wrote this draft").first().innerText());
  else if (await approve.count()) {
    await approve.click(); // approval only, in this app; the post has no date, so nothing is scheduled
    await page.waitForTimeout(3000);
  }
  const now = page.getByRole("radio", { name: "Now" });
  console.log("Publish panel Now radios:", await now.count());
  if (await now.count()) {
    await expect(page.getByRole("radio", { name: "Schedule" })).toBeVisible();
    await expect(page.getByText(/YouTube gets the approved video with its title/)).toBeVisible();
    await page.getByRole("radio", { name: "Schedule" }).check();
    await shot(page, "publish-panel");
  } else {
    console.log("MAIN TEXT:", (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 3000));
  }
  console.log("CONSOLE ERRORS (post):", JSON.stringify(errors));
});
