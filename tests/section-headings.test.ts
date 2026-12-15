import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");

describe("section headings", () => {
  it.each(["settings/connections-tab", "settings/project-access-tab", "digest/digest-view", "reels/clone-dialog", "reels/record-dialog"])("%s: sentence case, the section style", (f) => {
    const src = read(`components/${f}.tsx`);
    expect(src).toContain("text-section text-muted-foreground");
    expect(src).not.toMatch(/uppercase/);
  });
});
