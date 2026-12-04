import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ManualPostTools } from "@/components/workspace/manual-post-tools";

/** LinkedIn and X are posted by hand: copy the approved text, and download the pictures when there are some. */
describe("manual post tools", () => {
  it("offers the copy always and the download only when the approved draft has pictures", () => {
    const html = (hasPictures: boolean) => renderToStaticMarkup(createElement(ManualPostTools, { base: "/api/v1/workspaces/w/brands/b", id: "p1", hasPictures }));
    expect(html(true)).toContain("Copy approved text");
    expect(html(true)).toContain("Download pictures");
    expect(html(false)).toContain("Copy approved text");
    expect(html(false)).not.toContain("Download pictures");
  });
});
