import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayRow } from "@/components/calendar/month-grid";
import { pictureState } from "@/components/workspace/post-review/review-state";

describe("the calendar's day popover rows", () => {
  it("say how many usable pictures a post has against its minimum only when it is short", () => {
    expect(pictureState("INSTAGRAM_CAROUSEL", "INSTAGRAM", ["w/b/1.jpg"])).toBe("1 / 2 pictures");
    expect(pictureState("INSTAGRAM_CAROUSEL", "INSTAGRAM", ["w/b/1.jpg", "w/b/2.png"])).toBe("1 / 2 pictures");
    expect(pictureState("INSTAGRAM_POST", "INSTAGRAM", [])).toBe("0 / 1 picture");
    expect(pictureState("INSTAGRAM_POST", "INSTAGRAM", ["w/b/1.jpg"])).toBeNull();
    expect(pictureState("INSTAGRAM_CAROUSEL", "INSTAGRAM", ["w/b/1.jpg", "w/b/2.jpg", "w/b/3.jpg"])).toBeNull();
    expect(pictureState("FACEBOOK_POST", "META", [])).toBeNull();
  });
  it("show the post's picture beside the row", () => {
    const html = renderToStaticMarkup(createElement("ul", null, createElement(DayRow, { onClick: () => {}, meta: "10:00", status: null, title: "Oak", thumb: createElement("img", { src: "https://s/1", alt: "" }) })));
    expect(html).toContain('src="https://s/1"');
    expect(html.indexOf("https://s/1")).toBeLessThan(html.indexOf("Oak"));
  });
});

describe("the calendar's post drawer", () => {
  it("is the standard resizable peek, not a fixed 440 px one", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "components/workspace/calendar-board.tsx"), "utf8");
    expect(src).not.toContain("fixedWidth");
  });
});
