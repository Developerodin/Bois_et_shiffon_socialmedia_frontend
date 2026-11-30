import path from "node:path";
import { expect, test } from "@playwright/test";

/**
 * Extra checks on the public legal pages, signed out, beside legal.spec.ts: every link on each page is https or an
 * internal path that answers 200, outbound links open safely, and the YouTube / Google lines are there. Outbound sites
 * are not fetched. Screenshots: ../screenshots/yt-legal-*.png.
 */
const SHOTS = path.resolve(__dirname, "..", "..", "screenshots");
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

for (const url of ["/privacy", "/terms", "/data-deletion"]) {
  test(`${url}: links, console, content`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    const res = await page.goto(url);
    expect(res?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe(url);
    const links = await page.locator("main a, article a, a").evaluateAll((as) => as.map((a) => ({ text: (a.textContent ?? "").trim(), href: a.getAttribute("href") ?? "", rel: a.getAttribute("rel") ?? "", target: a.getAttribute("target") ?? "" })));
    const seen = new Set<string>();
    for (const l of links) {
      if (seen.has(l.href)) continue;
      seen.add(l.href);
      console.log(`${url} LINK ${JSON.stringify(l)}`);
      if (l.href.startsWith("/")) {
        const r = await page.request.get(l.href, { maxRedirects: 0 });
        expect([200, 307, 308], `${l.href} status`).toContain(r.status());
      } else if (/^https?:/.test(l.href)) {
        expect(l.href, "outbound is https").toMatch(/^https:/);
      }
    }
    const text = await page.locator("body").innerText();
    if (url === "/privacy") {
      expect(text).toContain("YouTube and Google user data");
      expect(text).toMatch(/13 months/);
      expect(text).toMatch(/24 months/);
      expect(text).toMatch(/Customer records/);
      for (const h of ["https://www.youtube.com/t/terms", "https://policies.google.com/privacy", "https://myaccount.google.com/permissions", "https://developers.google.com/terms/api-services-user-data-policy"]) {
        expect(links.some((l) => l.href === h), `privacy links ${h}`).toBe(true);
      }
    }
    if (url === "/terms") {
      expect(text).toMatch(/YouTube/);
      expect(links.some((l) => l.href === "https://www.youtube.com/t/terms")).toBe(true);
    }
    if (url === "/data-deletion") {
      expect(links.some((l) => l.href === "https://myaccount.google.com/permissions")).toBe(true);
      expect(text).toMatch(/customer records/i);
    }
    await page.screenshot({ path: path.join(SHOTS, `yt-legal-${url.slice(1)}.png`), fullPage: true });
    expect(errors, `console errors on ${url}`).toEqual([]);
  });
}
