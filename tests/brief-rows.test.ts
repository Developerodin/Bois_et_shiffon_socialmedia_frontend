import { describe, expect, it } from "vitest";
import { briefRows } from "@/components/workspace/post-review/brief-section";

/** N2: the Brief's Products row never contradicts the post's product cards. */
describe("briefRows", () => {
  const brief = { goal: "Sell", audience: "Homes", keyMessage: "Oak lasts", products: [] };
  it("without product cards, says which products the brief named, or that none were", () => {
    expect(briefRows(brief, false).at(-1)).toEqual(["Products", "None named (team to choose)"]);
    expect(briefRows({ ...brief, products: ["Milo Sofa"] }, false).at(-1)).toEqual(["Products", "Milo Sofa"]);
  });
  it("with the draft's product cards shown above, leaves the row out", () => {
    expect(briefRows(brief, true).map(([k]) => k)).toEqual(["Goal", "Audience", "Message"]);
  });
});
