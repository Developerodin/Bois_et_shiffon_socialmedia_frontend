import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const shell = vi.hoisted(() => ({ isPlatformAdmin: false }));
vi.mock("@/lib/server-fetch", () => ({ getShell: async () => shell }));

import { consoleTitle } from "@/lib/console-title";

const DIR = path.join(process.cwd(), "app/(console)/admin");
const files = fs.readdirSync(DIR, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));

describe("the console's tab titles", () => {
  it("are given to a platform admin only", async () => {
    shell.isPlatformAdmin = false;
    expect(await consoleTitle("People")()).toEqual({});
    shell.isPlatformAdmin = true;
    expect(await consoleTitle("People")()).toEqual({ title: "People" });
  });

  it("are set that way on every page, with no plain metadata that a 404 would carry", () => {
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const source = fs.readFileSync(path.join(DIR, f), "utf8");
      expect(source, f).not.toContain("export const metadata");
      if (path.basename(f) === "page.tsx") expect(source, f).toContain("export const generateMetadata = consoleTitle(");
    }
  });
});
