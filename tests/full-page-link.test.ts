import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * B1 (browser test 12-04): a studio reel opened by link (/calendar?post=<id>) had no "Open full page", because the link
 * came only from the calendar's cached list, which doesn't hold it yet. Both drawers now also learn it from the post the
 * drawer read (ContentView's onLoaded). Pinned from the source: the web's tests render without a DOM.
 */
const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");

describe("Open full page for a studio reel opened by link", () => {
  it("ContentView tells its caller the post it found", () => {
    const s = src("components/workspace/content-panels.tsx");
    expect(s).toContain("onLoaded?: (item: ContentItem) => void");
    expect(s).toContain("if (item) onLoaded?.(item);");
  });
  for (const f of ["components/workspace/calendar-board.tsx", "components/workspace/workspace.tsx"]) {
    it(`${f} takes the full page from the list or from the post the drawer read`, () => {
      const s = src(f);
      expect(s).toMatch(/post\?\.studio \|\| studioId === /);
      expect(s).toContain("if (p.studio) setStudioId(p.id);");
      expect(s).toMatch(/offersFullEditor\(post \?\? \(readPost\?\.id === (view\.id|shownId) \? readPost : undefined\)/);
    });
  }
});
