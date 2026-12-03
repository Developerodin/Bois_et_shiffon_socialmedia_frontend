import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./global-setup";

/**
 * The unsaved-changes bar and the site's dialog, at 1440 and 390 px, as the owner, on a post's draft editor.
 * Never saves: the caption is typed, then discarded. Any native dialog (window.confirm, beforeunload) fails the test.
 * Needs E2E_UNSAVED_POST=<content item id> and E2E_UNSAVED_BRAND=<workspaceId>/<brandId> (a draft with a caption).
 * Screenshots go to E2E_SHOT_DIR (default e2e/screenshots/, git-ignored).
 */

const SHOTS = process.env.E2E_SHOT_DIR ?? path.join(__dirname, "screenshots");
const POST = process.env.E2E_UNSAVED_POST;
const BRAND = process.env.E2E_UNSAVED_BRAND;

test.use({ storageState: authFile("owner") });
test.skip(!POST || !BRAND, "Set E2E_UNSAVED_POST and E2E_UNSAVED_BRAND (see the header).");

const bar = (page: Page) => page.getByRole("region", { name: "Unsaved changes" });

/** Records every native dialog (and dismisses it, so the page doesn't hang) and whether each keydown was cancelled. */
async function watch(page: Page) {
  const native: string[] = [];
  page.on("dialog", (d) => {
    native.push(`${d.type()}: ${d.message()}`);
    void d.dismiss();
  });
  // A bubbling listener on window runs after the guard's capturing one, so it sees whether the guard cancelled the key.
  await page.addInitScript(() => {
    (window as unknown as { __keys: string[] }).__keys = [];
    window.addEventListener("keydown", (e) => (window as unknown as { __keys: string[] }).__keys.push(`${e.key}:${e.defaultPrevented}`));
  });
  return native;
}
const lastKey = (page: Page) => page.evaluate(() => (window as unknown as { __keys: string[] }).__keys.at(-1));

async function openEditor(page: Page) {
  await page.goto(`/calendar?post=${encodeURIComponent(POST!)}`);
  const edit = page.getByRole("button", { name: "Edit", exact: true });
  await edit.click();
  return page.getByLabel("Caption");
}

for (const [name, viewport] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
  test.describe(`unsaved bar at ${name}`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page, baseURL }) => {
      const [workspaceId, brandId] = BRAND!.split("/");
      const r = await page.request.post("/api/v1/me/context", { data: { workspaceId, brandId }, headers: { Origin: new URL(baseURL!).origin } });
      expect(r.status(), "switching to E2E_UNSAVED_BRAND").toBe(200);
    });

    test("an untouched editor shows no bar and lets reload keys through", async ({ page }) => {
      const native = await watch(page);
      const caption = await openEditor(page);
      await expect(caption).toBeVisible();
      await expect(bar(page)).toHaveCount(0);
      await caption.focus();
      // Clean: the guard isn't attached, so the key isn't cancelled (headless Chromium may or may not reload on it).
      await page.keyboard.press("Control+r");
      await page.waitForLoadState("load");
      expect(await lastKey(page).catch(() => undefined)).not.toBe("r:true");
      expect(native).toEqual([]);
    });

    test("typing shows the bar; Ctrl+R asks in the bar; the site's dialog guards in-app navigation; Discard and reload reloads", async ({ page }) => {
      const native = await watch(page);
      const caption = await openEditor(page);
      await caption.fill("TEST caption, edited and never saved");

      // The bar appears, with Save (one editor that can save), Discard and Keep editing.
      await expect(bar(page)).toBeVisible();
      await expect(bar(page).getByRole("button", { name: "Save", exact: true })).toBeVisible();
      await expect(bar(page).getByRole("button", { name: "Discard", exact: true })).toBeVisible();
      // The editor's own Save is not under the bar.
      const save = page.getByRole("button", { name: /^Save as v/ });
      await save.scrollIntoViewIfNeeded();
      const [saveBox, barBox] = [await save.boundingBox(), await bar(page).boundingBox()];
      expect(saveBox!.y + saveBox!.height).toBeLessThanOrEqual(barBox!.y + 1);
      await page.screenshot({ path: path.join(SHOTS, `unsaved-bar-${name}.png`) });

      // Ctrl+R while dirty: cancelled, no native prompt, the bar offers Discard and reload.
      await caption.focus();
      await page.keyboard.press("Control+r");
      expect(await lastKey(page)).toBe("r:true");
      await expect(bar(page).getByRole("button", { name: "Discard and reload" })).toBeVisible();
      await expect(bar(page)).toContainText("Reloading now would lose them.");
      await page.screenshot({ path: path.join(SHOTS, `unsaved-bar-reload-${name}.png`) });

      // Keep editing hides the bar; the edit stays.
      await bar(page).getByRole("button", { name: "Keep editing" }).click();
      await expect(bar(page)).toHaveCount(0);
      await expect(caption).toHaveValue("TEST caption, edited and never saved");

      // In-app navigation asks with the site's dialog: closing the post, and (wide) a sidebar link.
      await page.getByRole("button", { name: "Close", exact: true }).first().click();
      const dialog = page.getByRole("dialog", { name: "Discard unsaved changes?" });
      await expect(dialog).toBeVisible();
      await page.screenshot({ path: path.join(SHOTS, `unsaved-dialog-${name}.png`) });
      await dialog.getByRole("button", { name: "Keep editing" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(caption).toHaveValue("TEST caption, edited and never saved");
      if (viewport.width >= 1280) {
        await page.getByRole("link", { name: "Products", exact: true }).click();
        await expect(dialog).toBeVisible();
        await dialog.getByRole("button", { name: "Keep editing" }).click();
        await expect(page).toHaveURL(/\/calendar/);
      }

      // Ctrl+R again, then Discard and reload: the page reloads with no native prompt, and the edit is gone.
      await caption.focus();
      await page.keyboard.press("Control+r");
      const loaded = page.waitForEvent("load");
      await bar(page).getByRole("button", { name: "Discard and reload" }).click();
      await loaded;
      await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
      await expect(bar(page)).toHaveCount(0);
      expect(native).toEqual([]);
    });

    test("browser Back/Forward on a dirty post: the URL goes back at once, Keep editing stays, Discard replays the move", async ({ page }) => {
      const native = await watch(page);
      const dialog = page.getByRole("dialog", { name: "Discard unsaved changes?" });
      const edit = page.getByRole("button", { name: "Edit", exact: true });
      const caption = page.getByLabel("Caption");
      // History the app made itself: the post, then closed (/calendar), then Back to the post. Forward is then a popstate
      // away from the dirty post, the same path browser Back takes.
      const dirtyAfterBack = async () => {
        await page.goto(`/calendar?post=${encodeURIComponent(POST!)}`);
        await edit.waitFor();
        await page.getByRole("button", { name: "Close", exact: true }).first().click();
        await expect(page).not.toHaveURL(/post=/);
        await page.goBack();
        await expect(page).toHaveURL(/post=/);
        await edit.click();
        await caption.fill("TEST caption, then Forward");
      };

      await dirtyAfterBack();
      await page.goForward();
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/post=/);
      await dialog.getByRole("button", { name: "Keep editing" }).click();
      await expect(caption).toHaveValue("TEST caption, then Forward");
      await expect(page).toHaveURL(/post=/);
      // The bar's Discard closes the editor, so the next page load has nothing to warn about.
      await bar(page).getByRole("button", { name: "Discard", exact: true }).click();
      await expect(caption).toHaveCount(0);

      await dirtyAfterBack();
      await page.goForward();
      await dialog.getByRole("button", { name: "Discard changes" }).click();
      await expect(caption).toHaveCount(0);
      await expect(page).not.toHaveURL(/post=/);
      expect(native).toEqual([]);
    });

    test("Discard in the dialog leaves without a native prompt", async ({ page }) => {
      const native = await watch(page);
      const caption = await openEditor(page);
      await caption.fill("TEST caption, discarded");
      await page.getByRole("button", { name: "Close", exact: true }).first().click();
      const dialog = page.getByRole("dialog", { name: "Discard unsaved changes?" });
      await dialog.getByRole("button", { name: "Discard changes" }).click();
      await expect(caption).toHaveCount(0);
      await expect(bar(page)).toHaveCount(0);
      await expect(page).not.toHaveURL(/post=/);
      expect(native).toEqual([]);
    });
  });
}
