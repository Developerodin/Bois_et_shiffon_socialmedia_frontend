// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AdCards } from "@/components/performance/ads-creatives";
import type { AdCreative } from "@/shared";

afterEach(cleanup);
const ad = (adId: string, more: Partial<AdCreative> = {}): AdCreative => ({
  adId, name: `Ad ${adId}`, adSet: "Set", on: true, format: "image", picture: "https://cdn/x.jpg", title: "Table", text: "Hello", link: null,
  spend: "10.00", impressions: 100, clicks: 7, purchases: 2, purchaseValue: "300.00", ...more,
});
const c = (ads: AdCreative[], more = {}) => ({ range: { from: "2026-11-16", to: "2026-12-13" }, readAt: "", currency: "EUR", ads, more: 0, looks: true, whole: true, ...more });

describe("a campaign's ads", () => {
  it("shows each ad's picture, words and figures, four first", () => {
    const { container, getByRole, queryByText } = render(<AdCards c={c(["1", "2", "3", "4", "5"].map((i) => ad(i)))} />);
    expect(container.querySelectorAll("img")).toHaveLength(4);
    for (const s of ["Picture · On", "30.00×", "7.00%", "Hello"]) expect(container.textContent).toContain(s);
    expect(queryByText("Ad 5")).toBeNull();
    fireEvent.click(getByRole("button", { name: "Show all 5" }));
    expect(queryByText("Ad 5")).not.toBeNull();
  });
  it("leaves the only ad's figures to the campaign's totals", () => {
    const { container } = render(<AdCards c={c([ad("1")])} />);
    expect(container.querySelector("dl")).toBeNull();
    expect(container.textContent).toContain("This campaign has one ad");
    cleanup();
    const missing = render(<AdCards c={c([ad("1")], { whole: false })} />).container;
    expect(missing.querySelector("dl")).not.toBeNull();
    expect(missing.textContent).toContain("doesn't list every ad");
    expect(missing.textContent).not.toContain("This campaign has one ad");
  });
  it("says so without a picture, for a catalogue ad, and with no spend shows no ROAS", () => {
    const { container } = render(<AdCards c={c([ad("1", { format: "catalogue", spend: "0" }), ad("2")], { looks: false })} />);
    expect(container.textContent).toContain("only an example");
    expect(container.textContent).toContain("didn't send the pictures");
    expect(container.textContent).toContain("ROAS—");
    fireEvent.error(container.querySelector("img")!);
    expect(container.textContent).toContain("No picture");
    expect(container.textContent).not.toContain("archived");
  });
  it("says why an ad Meta no longer lists has no picture", () => {
    const { container } = render(<AdCards c={c([ad("1", { on: null, format: null, picture: null }), ad("2", { picture: null })])} />);
    expect(container.textContent!.match(/No picture: archived or deleted on Meta/g)).toHaveLength(1);
  });
});
